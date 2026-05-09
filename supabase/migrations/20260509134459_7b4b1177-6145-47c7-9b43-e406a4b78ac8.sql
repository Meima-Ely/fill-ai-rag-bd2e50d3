DELETE FROM public.document_fields
WHERE field_name ~ '^field_\d+$'
  AND source IS NULL
  AND document_id IN (
    SELECT document_id FROM public.document_fields WHERE source = 'ai_template'
  );