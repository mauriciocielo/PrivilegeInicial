import { useState } from 'react';
import { Pause, Play } from 'lucide-react';
import styles from './inicio.module.css';

export default function Arcos() {
  const [playing, setPlaying] = useState(true);

  return (
    <div className={styles.scene} data-playing={playing}>
      <svg className={styles.art} viewBox="0 0 480 450" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="privilege-wine" x2="1" y2=".5"><stop stopColor="#350007"/><stop offset="1" stopColor="#811e24"/></linearGradient>
          <pattern id="privilege-lines" width="5" height="5" patternUnits="userSpaceOnUse"><path stroke="#dfbc80" strokeWidth=".8" d="M1 0v5"/></pattern>
          <path id="privilege-arch" fillRule="evenodd" d="M0 450V188a140 140 0 0 1 280 0v262h-64V188a76 76 0 0 0-152 0v262Z"/>
        </defs>
        <rect width="480" height="450" fill="#efe9de"/>
        <g className={styles.sun}>
          <circle cx="322" cy="143" r="91" fill="#c5a364"/>
          <circle className={styles.halo} cx="322" cy="143" r="105" fill="none" stroke="#b89351" strokeDasharray="660"/>
        </g>
        <use href="#privilege-arch" x="165" y="130" fill="#d2bd99"/>
        <use href="#privilege-arch" x="68" fill="url(#privilege-wine)"/>
        <use className={styles.filigree} href="#privilege-arch" x="38" fill="url(#privilege-lines)"/>
        <path fill="#600000" d="M128 450v-34h54v-34h54v-34h54v-34h54v-34h54v-34h82v204Z"/>
        <path id="privilege-rails" fill="none" d="M128 450 480 228M196 450 480 271M264 450 480 314M332 450 480 357M400 450 480 400"/>
        <use href="#privilege-rails" stroke="#dfbc80"/>
        <use className={styles.glint} href="#privilege-rails" stroke="#fff0bb" strokeWidth="3" strokeLinecap="round" strokeDasharray="96 520"/>
      </svg>
      <button type="button" className={styles.motion} onClick={() => setPlaying(current => !current)}>
        <span className={styles.pause}> <Pause size={16} /><span>Pausar anima&ccedil;&atilde;o</span></span>
        <span className={styles.play}> <Play size={16} /><span>Iniciar anima&ccedil;&atilde;o</span></span>
      </button>
    </div>
  );
}
