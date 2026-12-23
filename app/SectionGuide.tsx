import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ArrowDown } from 'lucide-react';
import styles from './inicio.module.css';

const sections = [
  ['inicio', 'Início'], ['especialidades', 'Especialidades'], ['pessoal', 'Finanças pessoais'],
  ['resultados', 'Resultados'], ['solucoes', 'Soluções'], ['quem-somos', 'Quem somos'],
  ['cnds', 'Certidões'], ['impostometro', 'Impostômetro'], ['faq', 'Dúvidas'],
  ['contato', 'Contato'], ['rodape', 'Mais links'],
];

export default function SectionGuide() {
  const [current, setCurrent] = useState(0);
  const progress = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const targets = sections.map(([id]) => document.getElementById(id));
    let frame = 0;
    function update() {
      frame = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const fraction = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      let index = 0;
      targets.forEach((target, i) => {
        if (target && target.getBoundingClientRect().top <= window.innerHeight * .3) index = i;
      });
      setCurrent(fraction === 1 ? sections.length - 1 : index);
      if (progress.current) progress.current.style.transform = `scaleX(${fraction})`;
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    if (targets[0]) observer?.observe(targets[0]);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, []);

  function jump(index: number) {
    document.getElementById(sections[index][0])?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }

  return (
    <>
      <div className={styles.progress} ref={progress} aria-hidden="true" />
      <div className={styles.guide} role="navigation" aria-label="Navegar pelas seções" hidden={current === 0}>
        <button type="button" onClick={() => jump(current - 1)} aria-label="Seção anterior"><ArrowUp size={17}/></button>
        <select aria-label="Ir para a seção" value={current} onChange={event => jump(Number(event.target.value))}>
          {sections.map(([id, title], i) => <option key={id} value={i}>{title}</option>)}
        </select>
        <button type="button" onClick={() => jump((current + 1) % sections.length)}
          aria-label={current === sections.length - 1 ? 'Voltar ao início' : 'Próxima seção'}>
          {current === sections.length - 1 ? <ArrowUp size={17}/> : <ArrowDown size={17}/>}
        </button>
      </div>
    </>
  );
}
