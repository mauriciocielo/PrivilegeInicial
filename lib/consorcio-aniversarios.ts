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
export function mensagemAniversario(nome: string, empresa: boolean, curta = false) {
  const cadastro = nome.trim().replace(/\s+/g, ' ');
  if (empresa) {
    const equipe = cadastro ? `à equipe da ${cadastro}` : 'a toda a equipe';
    return curta
      ? `Parabéns ${equipe} por mais um ano de história! Que venham muitas conquistas para vocês. 🎉`
      : `Parabéns ${equipe} por mais um ano de história! 🎉\n\nPor trás de cada conquista há pessoas que fazem a diferença todos os dias. Que vocês tenham muitos motivos para se orgulhar do que construíram juntos e ainda mais planos para realizar.\n\nUm abraço a todos!`;
  }
  const primeiro = cadastro.split(' ')[0];
  const nomeCurto = primeiro === primeiro.toUpperCase()
    ? primeiro.toLowerCase().replace(/(^|[-’'])\p{L}/gu, letra => letra.toUpperCase())
    : primeiro;
  const saudacao = `Feliz aniversário${nomeCurto ? ', ' + nomeCurto : ''}! 🎂`;
  return curta
    ? `${saudacao} Que seu dia tenha abraços apertados, boas risadas e a companhia de quem você ama!`
    : `${saudacao}\n\nEspero que hoje sobre tempo para celebrar com quem você ama. Que este novo ano de vida traga saúde, boas surpresas e a alegria de realizar aquele plano que você guarda com carinho.\n\nUm grande abraço! 🎉`;
}
