export const syncNote = (r) => {
  const parts = [r.added && `${r.added} added`, r.updated && `${r.updated} updated`, r.removed && `${r.removed} no longer needed`].filter(Boolean)
  return `${parts.length ? parts.join(', ') : 'Your list was already up to date'}${r.already_listed.length ? `. Already on your list: ${r.already_listed.join(', ').toLowerCase()}` : ''}.`
}
