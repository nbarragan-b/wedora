// Sin dependencias de Deno: se prueba con `npm test`.

const encoder = new TextEncoder();

/**
 * Corta las líneas de más de 75 bytes como pide el formato ICS (RFC 5545): la continuación
 * empieza con un espacio. Nunca corta un carácter de varios bytes (tildes, "·") por la mitad.
 */
export function foldIcs(ics: string): string {
  return ics
    .split('\r\n')
    .map((line) => {
      if (encoder.encode(line).length <= 75) return line;
      const parts: string[] = [];
      let current = '';
      let size = 0;
      for (const char of line) {
        const bytes = encoder.encode(char).length;
        // La primera línea admite 75 bytes; las siguientes, 74 más el espacio inicial.
        const limit = parts.length ? 74 : 75;
        if (size + bytes > limit) {
          parts.push(current);
          current = '';
          size = 0;
        }
        current += char;
        size += bytes;
      }
      parts.push(current);
      return parts.join('\r\n ');
    })
    .join('\r\n');
}
