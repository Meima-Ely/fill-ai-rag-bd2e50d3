import * as React from 'npm:react@18.3.1'
import {
  Body, Button, Container, Head, Heading, Html, Preview, Section, Text,
} from 'npm:@react-email/components@0.0.22'
import type { TemplateEntry } from './registry.ts'

const SITE_NAME = 'FillAI'

interface SignatureRequestProps {
  signerName?: string
  senderName?: string
  documentName?: string
  message?: string
  signUrl?: string
}

const capitalize = (name?: string) =>
  (name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ')

const SignatureRequestEmail = ({
  signerName,
  senderName,
  documentName,
  message,
  signUrl,
}: SignatureRequestProps) => {
  const displayName = capitalize(signerName) || 'Madame, Monsieur'
  const sender = senderName || `un utilisateur ${SITE_NAME}`
  const docName = documentName || 'un document'
  return (
    <Html lang="fr" dir="ltr">
      <Head />
      <Preview>
        {sender} vous demande de signer {docName}
      </Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>Bonjour {displayName},</Heading>
          <Text style={text}>
            <strong>{sender}</strong> vous a transmis le document{' '}
            <strong>«&nbsp;{docName}&nbsp;»</strong> pour signature électronique.
            Merci de prendre quelques instants pour le consulter et le signer
            en cliquant sur le bouton ci-dessous.
          </Text>
          {message ? (
            <>
              <Text style={{ ...text, marginBottom: '6px', fontWeight: 600 }}>
                Message de l'expéditeur&nbsp;:
              </Text>
              <Section style={quote}>
                <Text style={quoteText}>{message}</Text>
              </Section>
            </>
          ) : null}
          {signUrl ? (
            <Section style={{ textAlign: 'center', margin: '28px 0' }}>
              <Button href={signUrl} style={button}>Signer le document</Button>
            </Section>
          ) : null}
          {signUrl ? (
            <Text style={small}>
              Ou copiez ce lien dans votre navigateur&nbsp;:<br />
              <span style={{ color: '#0070e8' }}>{signUrl}</span>
            </Text>
          ) : null}
          <Text style={footer}>
            Cordialement,<br />
            L'équipe {senderName || SITE_NAME}
          </Text>
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: SignatureRequestEmail,
  subject: (data: Record<string, any>) =>
    `Demande de signature : ${data?.documentName || 'document'}`,
  displayName: 'Demande de signature',
  previewData: {
    signerName: 'marie dupont',
    senderName: 'Jean Martin',
    documentName: 'Contrat de stage',
    message: 'Merci de signer avant vendredi.',
    signUrl: 'https://example.com/sign/abc123',
  },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'DM Sans, Arial, sans-serif', color: '#0F1A23' }
const container = { padding: '24px', maxWidth: '560px', margin: '0 auto' }
const h1 = { fontSize: '20px', fontWeight: 'bold', margin: '0 0 12px' }
const text = { fontSize: '14px', lineHeight: '1.6', color: '#475569', margin: '0 0 16px' }
const quote = { borderLeft: '3px solid #0070e8', padding: '8px 12px', margin: '16px 0', backgroundColor: '#f1f5f9' }
const quoteText = { fontSize: '13px', color: '#334155', margin: 0 }
const button = { backgroundColor: '#0070e8', color: '#ffffff', padding: '12px 24px', borderRadius: '8px', fontWeight: 600, textDecoration: 'none', fontSize: '14px' }
const small = { fontSize: '12px', color: '#94a3b8', textAlign: 'center' as const }
const footer = { fontSize: '12px', color: '#94a3b8', marginTop: '32px', textAlign: 'center' as const }
