/** Confirmation shown before disconnecting any source: the exact number of documents that leave the library. */
export function disconnectWarning(name: string, visible: number, hidden = 0, items = 'archivos') {
 const main = visible === 1 ? 'Se quitará 1 documento de tu biblioteca' : `Se quitarán ${visible} documentos de tu biblioteca`;
 const extra = hidden > 0 ? ` y ${hidden} más que ${hidden === 1 ? 'tenías oculto (excluido o sin acceso)' : 'tenías ocultos (excluidos o sin acceso)'}` : '';
 return `${main}${extra}. Tus ${items} en ${name} no se tocan.`;
}
