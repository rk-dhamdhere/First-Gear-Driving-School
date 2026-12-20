import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Card } from '@/components/design-system/components'
import { drivingSyllabus, type SyllabusChapter } from '@/data/drivingSyllabus'
import { site } from '@/content/site'

function SyllabusChapterCard({ chapter }: { chapter: SyllabusChapter }) {
  const previewDrills = chapter.drills.slice(0, 3)
  const remainingDrills = chapter.drills.length - previewDrills.length

  return (
    <Card className="public-syllabus-card">
      <div aria-hidden="true" className="public-syllabus-illustration">
        <ChapterPictogram variant={chapter.illustration} />
      </div>
      <div className="public-syllabus-card-meta">
        <span>{site.syllabus.chapterPrefix} {chapter.number} · {chapter.drills.length} {site.syllabus.drills}</span>
      </div>
      <h3>{chapter.title}</h3>
      <div className="public-syllabus-tip">
        <span>{chapter.tip.label}</span>
        <p>{chapter.tip.rule}</p>
      </div>
      <p className="public-syllabus-drill-preview">
        {previewDrills.join(' · ')}{remainingDrills > 0 && ` · +${remainingDrills} ${site.syllabus.more}`}
      </p>
      <Link className="public-syllabus-open" to={`/syllabus/${chapter.slug}`}>
        {site.syllabus.openChapter} <ArrowRight aria-hidden="true" className="size-4" />
      </Link>
    </Card>
  )
}

function ChapterPictogram({
  variant,
}: {
  variant: (typeof drivingSyllabus)[number]['illustration']
}) {
  return (
    <svg className="public-syllabus-pictogram" viewBox="0 0 300 160">
      <path d="M20 135H280" fill="none" stroke="#d4d2cc" strokeDasharray="3 8" strokeLinecap="round" strokeWidth="3" />
      {variant === 'track' && (
        <g fill="none" stroke="#18181a" strokeLinecap="round" strokeWidth="6">
          <circle cx="95" cy="76" r="43" />
          <circle cx="95" cy="76" r="9" />
          <path d="M95 33v34m-30 30 25-16m40 16-25-16" />
          <rect fill="#ffc900" height="48" rx="8" stroke="none" width="18" x="182" y="52" />
          <rect height="42" rx="8" width="18" x="212" y="58" />
          <rect height="35" rx="8" width="18" x="242" y="65" />
        </g>
      )}
      {variant === 'drive' && (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M38 104h45m18 0h44m17 0h95" stroke="#18181a" strokeWidth="6" />
          <rect fill="#fff" height="28" rx="12" stroke="#18181a" strokeWidth="5" width="56" x="39" y="90" />
          <path d="m166 58 31 22-31 22z" fill="#ffc900" stroke="#18181a" strokeWidth="5" />
          <path d="M219 110V72q0-12 12-12h25" stroke="#ffc900" strokeWidth="7" />
          <path d="m248 48 10 12-10 12" stroke="#18181a" strokeWidth="5" />
        </g>
      )}
      {variant === 'hill' && (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="m36 120 222-72" stroke="#18181a" strokeWidth="6" />
          <path d="M52 136h203" stroke="#18181a" strokeDasharray="3 9" strokeWidth="4" />
          <g transform="rotate(-18 142 88)">
            <rect fill="#ffc900" height="24" rx="7" stroke="#18181a" strokeWidth="4" width="66" x="108" y="75" />
            <circle cx="124" cy="102" fill="#18181a" r="5" />
            <circle cx="158" cy="102" fill="#18181a" r="5" />
          </g>
          <path d="m194 86 31-10" stroke="#ffc900" strokeWidth="7" />
          <path d="m216 66 12 10-7 13" stroke="#18181a" strokeWidth="4" />
        </g>
      )}
      {variant === 'stability' && (
        <g fill="none" stroke="#18181a" strokeLinecap="round" strokeWidth="5">
          <path d="M55 35v95m190-95v95M55 77h190" />
          <path d="M110 35v95m80-95v95" strokeDasharray="9 13" />
          <circle cx="150" cy="77" r="25" />
          <circle cx="150" cy="77" r="6" fill="#ffc900" />
          <path d="m150 52 13 25-13 25-13-25z" fill="#ffc900" />
        </g>
      )}
      {variant === 'reverse' && (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="5">
          <path d="M66 35v91m168-91v91M66 80h168" stroke="#18181a" />
          <path d="M111 35v45m78-45v45m-78 0v46m78-46v46" stroke="#18181a" strokeDasharray="7 9" />
          <path d="M150 123V91q0-11 11-11h20" stroke="#ffc900" strokeWidth="7" />
          <rect fill="#ffc900" height="22" rx="6" stroke="#18181a" width="33" x="133" y="116" />
          <circle cx="79" cy="50" r="4" fill="#18181a" />
          <circle cx="221" cy="50" r="4" fill="#18181a" />
        </g>
      )}
      {variant === 'parking' && (
        <g fill="none" stroke="#18181a" strokeLinecap="round" strokeWidth="5">
          <path d="M54 43v84m62-84v84m62-84v84m62-84v84" />
          <rect fill="#ffc900" height="29" rx="7" stroke="#18181a" width="38" x="126" y="73" />
          <path d="m146 61 12 12-12 12" stroke="#ffc900" strokeWidth="7" />
          <path d="M42 136h223" stroke="#d4d2cc" strokeDasharray="3 8" />
        </g>
      )}
      {variant === 'city' && (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M38 127h224M54 116V58h44v58m13 0V35h51v81m18 0V67h63v49" stroke="#18181a" strokeWidth="5" />
          <path d="M67 71h10m-10 17h10m38-31h12m-12 18h12m-12 18h12m53-10h12m-12 18h12" stroke="#b8b6b0" strokeWidth="4" />
          <path d="M141 127V96q0-12 12-12h33" stroke="#ffc900" strokeWidth="7" />
          <rect fill="#ffc900" height="18" rx="5" stroke="#18181a" strokeWidth="4" width="30" x="133" y="112" />
        </g>
      )}
      {variant === 'intersection' && (
        <g fill="none" stroke="#18181a" strokeLinecap="round" strokeLinejoin="round" strokeWidth="5">
          <path d="M150 26v108M38 80h224" />
          <circle cx="150" cy="80" r="29" />
          <path d="M150 51a29 29 0 0 1 27 19" stroke="#ffc900" strokeWidth="8" />
          <path d="m169 68 9 2-1 10" stroke="#18181a" />
          <circle cx="150" cy="33" r="5" fill="#ffc900" />
          <circle cx="246" cy="80" r="5" fill="#ffc900" />
        </g>
      )}
      {variant === 'highway' && (
        <g fill="none" strokeLinecap="round">
          <path d="M65 26 39 134m196-108 26 108M150 30v28m0 18v28m0 18v18" stroke="#18181a" strokeWidth="5" />
          <path d="M112 123h76" stroke="#d4d2cc" strokeDasharray="4 9" strokeWidth="4" />
          <rect fill="#ffc900" height="29" rx="8" stroke="#18181a" strokeWidth="5" width="41" x="130" y="66" />
          <path d="m182 93 23 14-23 14" stroke="#ffc900" strokeWidth="7" />
        </g>
      )}
      {variant === 'advanced' && (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="5">
          <path d="M48 124h55q14 0 14-14V71q0-14 14-14h74q14 0 14 14v16" stroke="#18181a" />
          <path d="M205 96V73" stroke="#ffc900" strokeWidth="8" />
          <path d="m194 83 11-12 11 12" stroke="#18181a" />
          <circle cx="55" cy="124" r="10" fill="#ffc900" />
          <path d="m244 37 7 15 16 2-12 10 4 16-15-8-14 8 3-16-12-10 16-2z" fill="#ffc900" stroke="#18181a" />
        </g>
      )}
    </svg>
  )
}

export default SyllabusChapterCard
