export function diasAteAniversario(data: string, hoje: string) {
  if (!data) return Infinity;
  const mesDia = data.slice(5);
  const ano = Number(hoje.slice(0, 4));
  for (let a = ano; a <= ano + 8; a++) {
    const iso = a + '-' + mesDia;
    if (iso >= hoje && Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString().startsWith(iso))
      return (Date.parse(iso) - Date.parse(hoje)) / 86400000;
  }
  return Infinity;
}
