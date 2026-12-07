ALTER TYPE public.document_type ADD VALUE IF NOT EXISTS 'transcripcion';
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS original_name text;
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS source_version text;
COMMENT ON COLUMN public.documents.original_name IS 'File name in the source when the title is derived (e.g. Zoom transcripts).';
COMMENT ON COLUMN public.documents.source_version IS 'Source revision marker (Drive modifiedTime) used to detect changes when source_modified_at holds the document''s own date.';