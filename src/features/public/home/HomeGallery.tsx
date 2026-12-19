const galleryScenes = [
  {
    className: 'public-home-gallery-scene public-home-gallery-scene--lesson',
    description: 'Illustrated placeholder for a learner practising a car lesson.',
  },
  {
    className: 'public-home-gallery-scene public-home-gallery-scene--coach',
    description: 'Illustrated placeholder for one-to-one instructor guidance.',
  },
  {
    className: 'public-home-gallery-scene public-home-gallery-scene--practice',
    description: 'Illustrated placeholder for a learner practising a manoeuvre.',
  },
]

function HomeGallery() {
  return (
    <section aria-label="FirstGear lesson gallery" className="public-home-gallery">
      <div className="public-container public-home-gallery-grid">
        {galleryScenes.map((scene) => (
          <figure className={scene.className} key={scene.className}>
            <svg aria-label={scene.description} role="img" viewBox="0 0 640 440">
              <rect fill="#e8e7e2" height="440" width="640" />
              <path d="M0 245 156 112l146 133v195H0z" fill="#d5d4ce" />
              <path d="m278 244 150-138 212 150v194H278z" fill="#cbc9c2" />
              <path d="M0 326h640v114H0z" fill="#b9b8b2" />
              <path d="M0 359h640" fill="none" stroke="#f3f2ee" strokeDasharray="28 22" strokeWidth="8" />
              {scene.className.includes('lesson') && (
                <g>
                  <path d="m142 286 23-45q11-20 38-23l64-6 55-55q13-12 33-12h92q21 0 37 18l43 49 43 13q20 6 25 27l5 38-17 20H154z" fill="#fff" stroke="#18181a" strokeLinejoin="round" strokeWidth="8" />
                  <path d="m280 216 42-49q7-8 19-8h57v57zm136-57h18q13 0 23 11l38 46h-79z" fill="#4a4b4d" stroke="#18181a" strokeLinejoin="round" strokeWidth="6" />
                  <circle cx="238" cy="324" fill="#18181a" r="35" />
                  <circle cx="478" cy="324" fill="#18181a" r="35" />
                  <path d="M156 274h-18m493 0 26 9" stroke="#ffc900" strokeLinecap="round" strokeWidth="12" />
                </g>
              )}
              {scene.className.includes('coach') && (
                <g>
                  <path d="M55 90h530v280H55z" fill="#b8c2c1" />
                  <path d="M55 271h530v99H55z" fill="#34363b" />
                  <path d="M100 92v175m440-175v175" stroke="#f3f2ee" strokeWidth="10" />
                  <circle cx="264" cy="174" fill="#18181a" r="44" />
                  <circle cx="421" cy="174" fill="#18181a" r="44" />
                  <path d="M198 272q12-69 66-69t66 69m24 0q12-69 67-69t66 69" fill="#f3f2ee" />
                  <circle cx="264" cy="174" fill="#d59d78" r="30" />
                  <circle cx="421" cy="174" fill="#d59d78" r="30" />
                  <path d="M203 282h117m30 0h140" stroke="#ffc900" strokeLinecap="round" strokeWidth="10" />
                </g>
              )}
              {scene.className.includes('practice') && (
                <g fill="none" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M82 112v250m476-250v250M82 231h476" stroke="#f3f2ee" strokeWidth="14" />
                  <path d="M202 112v119m238-119v119m-238 0v131m238-131v131" stroke="#f3f2ee" strokeDasharray="18 20" strokeWidth="10" />
                  <path d="M318 335v-75q0-26 27-26h49" stroke="#ffc900" strokeWidth="12" />
                  <rect fill="#ffc900" height="47" rx="12" stroke="#18181a" strokeWidth="7" width="74" x="290" y="315" />
                  <circle cx="226" cy="139" fill="#ffc900" r="12" />
                  <circle cx="414" cy="139" fill="#ffc900" r="12" />
                  <circle cx="102" cy="139" fill="#ffc900" r="12" />
                  <circle cx="546" cy="139" fill="#ffc900" r="12" />
                </g>
              )}
            </svg>
          </figure>
        ))}
      </div>
    </section>
  )
}

export default HomeGallery
