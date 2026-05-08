import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FileText, PenLine, Mail, Clock, Database } from "lucide-react";
import { format, subDays, startOfDay } from "date-fns";
import { fr } from "date-fns/locale";
import {
  BarChart, Bar, XAxis, YAxis, ResponsiveContainer, PieChart, Pie, Cell, Tooltip,
} from "recharts";

import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";

type Doc = { id: string; name: string; status: string; created_at: string; user_id: string };

export default function Dashboard() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [signed, setSigned] = useState(0);
  const [emails, setEmails] = useState(0);
  const [ragCovered, setRagCovered] = useState(0);
  const [activity, setActivity] = useState<{ day: string; count: number }[]>([]);
  const [leaderboard, setLeaderboard] = useState<{ user_id: string; count: number }[]>([]);

  useEffect(() => { (async () => {
    const since = subDays(new Date(), 30).toISOString();
    const [{ data: d }, { count: signedCount }, { count: emailsCount }, { data: rags }] = await Promise.all([
      supabase.from("documents").select("id,name,status,created_at,user_id").gte("created_at", since).order("created_at", { ascending: false }),
      supabase.from("signature_requests").select("*", { count: "exact", head: true }).eq("status", "signed").gte("signed_at", since),
      supabase.from("signature_requests").select("*", { count: "exact", head: true }).gte("created_at", since),
      supabase.from("rag_sources").select("status"),
    ]);
    const documents = (d || []) as Doc[];
    setDocs(documents);
    setSigned(signedCount || 0);
    setEmails(emailsCount || 0);
    if (rags) {
      const ready = rags.filter((r: any) => r.status === "ready").length;
      setRagCovered(rags.length ? Math.round((ready / rags.length) * 100) : 0);
    }

    // build daily activity
    const buckets: Record<string, number> = {};
    for (let i = 29; i >= 0; i--) {
      const day = format(subDays(new Date(), i), "MMM d");
      buckets[day] = 0;
    }
    documents.forEach((doc) => {
      const day = format(startOfDay(new Date(doc.created_at)), "MMM d");
      if (day in buckets) buckets[day]++;
    });
    setActivity(Object.entries(buckets).map(([day, count]) => ({ day, count })));

    // leaderboard
    const counts: Record<string, number> = {};
    documents.forEach((doc) => { counts[doc.user_id] = (counts[doc.user_id] || 0) + 1; });
    setLeaderboard(Object.entries(counts).map(([user_id, count]) => ({ user_id, count })).sort((a, b) => b.count - a.count).slice(0, 5));
  })(); }, []);

  const totalFilled = docs.filter((d) => d.status === "filled" || d.status === "ready").length;
  const timeSavedHrs = (docs.length * 0.25).toFixed(1);

  const metrics = [
    { label: "Documents remplis", value: totalFilled, icon: FileText },
    { label: "Documents signés", value: signed, icon: PenLine },
    { label: "E-mails envoyés", value: emails, icon: Mail },
    { label: "Temps gagné (est.)", value: `${timeSavedHrs} h`, icon: Clock },
  ];

  const ragData = [
    { name: "Indexé", value: ragCovered },
    { name: "Manquant", value: 100 - ragCovered },
  ];
  const PIE_COLORS = ["hsl(var(--primary))", "hsl(var(--muted))"];

  return (
    <div className="space-y-6">
      <PageHeader title="Tableau de bord" description="Activité de l'espace de travail sur les 30 derniers jours." />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map((m) => (
          <Card key={m.label}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{m.label}</CardTitle>
              <m.icon className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent><div className="text-2xl font-semibold">{m.value}</div></CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="text-base">Activité quotidienne</CardTitle></CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activity}>
                  <XAxis dataKey="day" tick={{ fontSize: 10 }} interval={4} />
                  <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                  <Tooltip cursor={{ fill: "hsl(var(--muted))" }} />
                  <Bar dataKey="count" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><Database className="h-4 w-4" />Couverture RAG</CardTitle></CardHeader>
          <CardContent>
            <div className="h-64 relative">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={ragData} cx="50%" cy="50%" innerRadius={48} outerRadius={72} dataKey="value">
                    {ragData.map((_, i) => <Cell key={i} fill={PIE_COLORS[i]} />)}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="text-2xl font-semibold">{ragCovered}%</div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Documents récents</CardTitle>
          <Link to="/documents"><Button variant="ghost" size="sm">Voir tout</Button></Link>
        </CardHeader>
        <CardContent className="p-0">
          {docs.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">Aucun document pour le moment.</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow><TableHead>Nom</TableHead><TableHead>Statut</TableHead><TableHead>Date</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {docs.slice(0, 5).map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="font-medium">{d.name}</TableCell>
                    <TableCell><Badge variant="secondary" className="capitalize">{d.status}</Badge></TableCell>
                    <TableCell className="text-sm text-muted-foreground">{format(new Date(d.created_at), "d MMM yyyy", { locale: fr })}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {leaderboard.length > 1 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Meilleurs contributeurs</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {leaderboard.map((l, i) => (
              <div key={l.user_id} className="flex items-center justify-between rounded-md bg-muted/30 p-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-primary text-sm font-semibold">{i + 1}</div>
                  <div className="font-mono text-sm">{l.user_id.slice(0, 12)}…</div>
                </div>
                <Badge>{l.count} doc{l.count > 1 ? "s" : ""}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
