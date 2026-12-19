type Scene = 'hero' | 'lesson' | 'coach' | 'practice'

const descriptions: Record<Scene, string> = {
  hero: 'Illustrated placeholder for a FirstGear lesson in Pune.',
  lesson: 'Illustrated placeholder for a learner practising a driving lesson.',
  coach: 'Illustrated placeholder for a learner and instructor in a car.',
  practice: 'Illustrated placeholder for a learner practising on a road.',
}

function CompanyImagePlaceholder({
  scene,
  className = '',
}: {
  scene: Scene
  className?: string
}) {
  return (
    <figure
      aria-label={descriptions[scene]}
      className={`public-company-art public-company-art--${scene} ${className}`}
      role="img"
    >
      <svg aria-hidden="true" preserveAspectRatio="xMidYMid slice" viewBox="0 0 960 620">
        <defs>
          <linearGradient id={`company-sky-${scene}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={scene === 'hero' ? '#555b61' : '#c8ded8'} />
            <stop offset="1" stopColor={scene === 'hero' ? '#25282d' : '#f3f2ee'} />
          </linearGradient>
          <linearGradient id={`company-road-${scene}`} x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#56585b" />
            <stop offset="1" stopColor="#242629" />
          </linearGradient>
        </defs>
        <rect fill={`url(#company-sky-${scene})`} height="620" width="960" />
        {scene === 'hero' && (
          <g>
            <circle cx="756" cy="112" fill="#ffdd00" opacity=".8" r="44" />
            <path d="M0 300 145 185l115 91 129-149 143 163 120-119 128 113 110-69v219H0z" fill="#34383c" />
            <path d="M0 358q223-82 451 4t509-15v273H0z" fill="#5a6259" />
            <path d="m349 620 191-278h91l254 278z" fill={`url(#company-road-${scene})`} />
            <path d="m585 620 8-92h20l17 92m18-177 6-70h13l12 70" fill="none" stroke="#f3f2ee" strokeDasharray="22 20" strokeWidth="8" />
            <path d="m255 416 25-64q15-34 60-38l153-8q33 0 57 29l44 58q30 6 46 27l9 54H242z" fill="#fff" stroke="#18181a" strokeWidth="9" />
            <path d="m349 316 5-2 112-6q20 0 34 17l35 47H320z" fill="#606c70" stroke="#18181a" strokeWidth="7" />
            <circle cx="321" cy="530" fill="#18181a" r="36" />
            <circle cx="558" cy="530" fill="#18181a" r="36" />
          </g>
        )}
        {scene === 'lesson' && (
          <g>
            <path d="M0 312q165-127 317-16t330 0 313-8v332H0z" fill="#9ab2a0" />
            <path d="M0 408q181-88 375-22t585-16v250H0z" fill="#6d816f" />
            <path d="M0 514h960v106H0z" fill="#56585b" />
            <path d="M0 568h960" stroke="#f3f2ee" strokeDasharray="32 28" strokeWidth="7" />
            <circle cx="135" cy="252" fill="#496d53" r="75" />
            <path d="M130 252v214m-34-134 35 42 46-58" fill="none" stroke="#493b30" strokeWidth="17" />
            <path d="m263 413 25-61q14-32 57-37l136-8q34 0 58 29l46 58q34 6 46 28l7 55H250z" fill="#fff" stroke="#18181a" strokeWidth="8" />
            <path d="m353 323 113-5q21 0 34 18l31 43H324z" fill="#73888a" stroke="#18181a" strokeWidth="7" />
            <circle cx="327" cy="527" fill="#18181a" r="33" />
            <circle cx="550" cy="527" fill="#18181a" r="33" />
            <path d="M669 318q-4-48 38-52t47 39l-2 38h-78z" fill="#9b654d" />
            <path d="M662 424q10-77 50-78t51 78v44h-101z" fill="#ffdd00" />
          </g>
        )}
        {scene === 'coach' && (
          <g>
            <path d="M0 0h960v372H0z" fill="#d5d9d4" />
            <path d="M67 58h826v292H67z" fill="#a9c5c4" />
            <path d="M67 277h826v73H67z" fill="#6f7473" />
            <path d="M475 58v292" stroke="#f3f2ee" strokeWidth="12" />
            <circle cx="313" cy="184" fill="#18181a" r="60" />
            <circle cx="652" cy="184" fill="#18181a" r="60" />
            <circle cx="313" cy="187" fill="#bd896b" r="43" />
            <circle cx="652" cy="187" fill="#98674f" r="43" />
            <path d="M211 354q8-134 102-134t105 134m132 0q8-134 102-134t105 134" fill="#ffdd00" />
            <path d="M0 431h960v189H0z" fill="#e1dfd7" />
            <path d="m154 620 79-154h503l73 154z" fill="#b9b7af" />
            <path d="M215 515h530" stroke="#f3f2ee" strokeDasharray="22 18" strokeWidth="7" />
          </g>
        )}
        {scene === 'practice' && (
          <g>
            <path d="M0 0h960v620H0z" fill="#c4d6ce" />
            <path d="M0 306q226-82 459 0t501-7v321H0z" fill="#76917b" />
            <path d="M92 620 301 260h364l214 360z" fill="#505357" />
            <path d="m370 620 19-114h20l22 114m30-206 9-91h15l14 91" fill="none" stroke="#f3f2ee" strokeDasharray="23 20" strokeWidth="8" />
            <path d="M0 445h222m520-15h218" stroke="#ffdd00" strokeWidth="13" />
            <path d="m310 380 20-48q13-25 46-28l122-4q29 0 48 24l36 44q27 5 38 22l6 44H299z" fill="#fff" stroke="#18181a" strokeWidth="8" />
            <path d="m390 314 103-3q17 0 28 15l26 38H365z" fill="#718183" stroke="#18181a" strokeWidth="7" />
            <circle cx="360" cy="465" fill="#18181a" r="31" />
            <circle cx="554" cy="465" fill="#18181a" r="31" />
          </g>
        )}
      </svg>
      <figcaption>FirstGear story photo · placeholder</figcaption>
    </figure>
  )
}

export default CompanyImagePlaceholder
