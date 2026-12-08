ALTER TYPE public.document_type ADD VALUE IF NOT EXISTS 'presentacion_html';
ALTER TYPE public.document_status ADD VALUE IF NOT EXISTS 'revisar';
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS status_reason text;
COMMENT ON COLUMN public.documents.status_reason IS 'Plain-language reason shown in the document card when status needs explaining (e.g. revisar: very little text extracted).';