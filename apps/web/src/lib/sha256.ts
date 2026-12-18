/** SHA-256 heksadesimal (huruf kecil) dari berkas/blob/buffer lewat `crypto.subtle`, dihitung di browser. */
export async function sha256Hex(input: Blob | ArrayBuffer | Uint8Array): Promise<string> {
  const data = input instanceof Blob ? await input.arrayBuffer() : input
  const digest = await crypto.subtle.digest('SHA-256', data as BufferSource)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}
