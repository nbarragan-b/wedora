/** Para comparar nombres sin distinguir mayúsculas, tildes ni espacios de más: "  José  Pérez" = "jose perez". */
export function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
