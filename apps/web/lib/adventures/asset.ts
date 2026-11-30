/** Endereço de um arquivo de /public respeitando o base path (export estático no GitHub Pages). */
export const asset = (src: string) => (src.startsWith("/") ? `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${src}` : src);
