import { cn } from '@/lib/utils'
import { PARTS, ZONES } from './liftMap'

// Owner: Si Qi - the drawing on the Lift X-ray: a cutaway of the motor room, shaft, car and pit.
// It only draws. LiftXrayView.jsx decides which pins to show and which one is selected.
// Each pin has the same number as its row in the list beside it. Tapping a pin opens that row;
// the rows do the same job for keyboard and screen reader users.
// Colours are the theme tokens, matched to the severity labels (SEVERITY_META).

const PIN = {
  critical: { dot: 'fill-destructive', text: 'fill-destructive-foreground' },
  major:    { dot: 'fill-accent', text: 'fill-accent-foreground' },
  minor:    { dot: 'fill-muted-foreground', text: 'fill-background' },
}

const CAR = { x: 132, w: 122, h: 112 }
const CAR_Y = { A: 192, B: 250, C: 346 }   // where the car stops when a zone is picked
const TRAVEL = 'motion-safe:transition-transform motion-safe:duration-1000 motion-safe:ease-in-out'

// pin = { fault, label, named }: label is its number in the list, named shows the part's name
function Pin({ pin, onSelect }) {
  const { fault, label, named } = pin
  const { x, y, inCar } = PARTS[fault.code_]
  const style = PIN[fault.severity]
  // Name tag under the pin, kept inside the drawing (car parts are drawn relative to the car)
  const width = fault.part.length * 7.2 + 18
  const shift = inCar ? CAR.x : 0
  const left = Math.min(402 - width, Math.max(18, x + shift - width / 2)) - shift
  return (
    <g data-testid={`pin-${fault.code_}`} onClick={() => onSelect(fault)} className="cursor-pointer">
      {named && <circle cx={x} cy={y} r="22" className={style.dot} fillOpacity="0.25" />}
      <circle cx={x} cy={y} r="15" strokeWidth="2.5" className={cn(style.dot, 'stroke-card')} />
      <text x={x} y={y + 5} textAnchor="middle" fontSize="14" fontWeight="700" className={style.text}>{label}</text>
      {named && (
        <>
          <rect x={left} y={y + 24} width={width} height="24" rx="7" className="fill-foreground" />
          <text x={left + width / 2} y={y + 40.5} textAnchor="middle" fontSize="13" fontWeight="600" className="fill-background">{fault.part}</text>
        </>
      )}
    </g>
  )
}

//   pins      what to show, see Pin
//   focus     zone the car travels to ('A' | 'B' | 'C')
export default function LiftXray({ pins, focus, onSelect, label }) {
  const carY = CAR_Y[focus] ?? CAR_Y.B
  // The named pin is drawn last, so its tag is on top
  const drawn = pins.filter((pin) => PARTS[pin.fault.code_]).sort((x, y) => Boolean(x.named) - Boolean(y.named))
  const draw = (inCar) => drawn
    .filter((pin) => Boolean(PARTS[pin.fault.code_].inCar) === inCar)
    .map((pin) => <Pin key={pin.fault.id} pin={pin} onSelect={onSelect} />)

  return (
    <svg viewBox="12 16 396 484" role="img" aria-label={label} className="mx-auto block w-full max-w-[340px] select-none text-primary dark:text-foreground">
      <defs>
        <clipPath id="xray-shaft"><rect x="100" y="161" width="200" height="331" /></clipPath>
      </defs>

      {/* The building, with the motor room on the roof */}
      <path d="M44 160H376V492H44Z" className="fill-foreground/[0.04]" />
      <rect x="20" y="24" width="380" height="136" rx="8" className="fill-card" />
      <rect x="120" y="160" width="180" height="332" className="fill-card" />
      <g fill="none" stroke="currentColor" strokeOpacity="0.55" strokeWidth="2">
        <rect x="20" y="24" width="380" height="136" rx="8" />
        <path d="M120 160V492H300V160" />
        <path d="M44 285H120M44 405H120M300 285H376M300 405H376" strokeWidth="4" strokeOpacity="0.2" />
        <path d="M112 212V281M112 332V401" strokeWidth="4" strokeOpacity="0.4" />
        <path d="M126 160V492M294 160V492" strokeOpacity="0.18" />
        {/* Controller cabinet */}
        <rect x="42" y="62" width="46" height="86" rx="4" /><path d="M50 74H80M50 83H80" />
        {/* Brake, machine bed, ropes to the car and the counterweight */}
        <path d="M243 86H284V114H243M168 136H262M187 100V160M243 100L278 136V160" />
        {/* Governor and backup power box */}
        <circle cx="335" cy="126" r="14" /><path d="M335 140V160" /><rect x="308" y="42" width="44" height="28" rx="4" />
        {/* Buffers in the pit */}
        <path d="M160 477H180M165 492V477M175 492V477M230 477H250M235 492V477M245 492V477" />
      </g>
      {/* The wheel turns as the car travels */}
      <g className={cn(TRAVEL, '[transform-box:fill-box] [transform-origin:center]')} style={{ transform: `rotate(${carY * 2}deg)` }}>
        <circle cx="215" cy="100" r="28" className="fill-card" stroke="currentColor" strokeOpacity="0.7" strokeWidth="2" />
        <path d="M215 74V126M189 100H241" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2" />
        <circle cx="215" cy="100" r="7" fill="currentColor" fillOpacity="0.5" />
      </g>

      <g fontSize="13" fontWeight="600" className="pointer-events-none fill-muted-foreground">
        <text x="34" y="46">{ZONES[0].label}</text>
        <text x="310" y="482">Lift pit</text>
        <text x="310" y="184">Lift shaft</text>
      </g>

      {/* Moving parts, cut off at the top of the shaft */}
      <g clipPath="url(#xray-shaft)">
        <g className={TRAVEL} style={{ transform: `translateY(${560 - carY}px)` }}>
          <path d="M278 0V-600" stroke="currentColor" strokeOpacity="0.4" strokeWidth="2" />
          <rect x="268" y="0" width="20" height="76" rx="3" fill="currentColor" fillOpacity="0.18" />
        </g>
        <g data-testid="car" className={TRAVEL} style={{ transform: `translate(${CAR.x}px, ${carY}px)` }}>
          <path d="M55 0V-600" stroke="currentColor" strokeOpacity="0.55" strokeWidth="2" />
          <rect width={CAR.w} height={CAR.h} rx="6" className="fill-muted" stroke="currentColor" strokeWidth="2" />
          <path d="M7 8V104" stroke="currentColor" strokeOpacity="0.4" strokeWidth="4" />
          <g fill="currentColor" opacity="0.22">
            <circle cx="64" cy="48" r="8" />
            <path d="M52 108V72Q52 59 64 59T76 72V108Z" />
          </g>
        </g>
      </g>
      {draw(false)}
      {/* Same movement as the car, outside the clip so a pin is never cut off */}
      <g className={TRAVEL} style={{ transform: `translate(${CAR.x}px, ${carY}px)` }}>{draw(true)}</g>
    </svg>
  )
}
