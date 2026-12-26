export type UnitFamily = 'length' | 'force' | 'pressure'

export interface UnitDefinition {
  family: UnitFamily
  factor: number
  label: string
}

export const units: Record<string, UnitDefinition> = {
  m: { family: 'length', factor: 1, label: 'metre' },
  mm: { family: 'length', factor: 0.001, label: 'millimetre' },
  ft: { family: 'length', factor: 0.3048, label: 'foot' },
  in: { family: 'length', factor: 0.0254, label: 'inch' },
  N: { family: 'force', factor: 1, label: 'newton' },
  kN: { family: 'force', factor: 1000, label: 'kilonewton' },
  lbf: { family: 'force', factor: 4.448221615, label: 'pound-force' },
  Pa: { family: 'pressure', factor: 1, label: 'pascal' },
  kPa: { family: 'pressure', factor: 1000, label: 'kilopascal' },
  MPa: { family: 'pressure', factor: 1000000, label: 'megapascal' },
}

export function convert(value: number, from: string, to: string) {
  if (!Number.isFinite(value)) throw new Error('Value must be finite')
  const source = units[from]
  const target = units[to]
  if (!source || !target) throw new Error('Unknown unit')
  if (source.family !== target.family) throw new Error('Incompatible unit families')
  return (value * source.factor) / target.factor
}

export function quadratic(a: number, b: number, c: number) {
  if (![a, b, c].every(Number.isFinite)) throw new Error('Coefficients must be finite')
  if (a === 0) throw new Error('A coefficient must be non-zero')
  const discriminant = b * b - 4 * a * c
  if (!Number.isFinite(discriminant)) throw new Error('Numerical result is outside the finite range')
  if (discriminant < 0) return { discriminant, roots: [] as number[], complex: true }
  const root = Math.sqrt(discriminant)
  return { discriminant, roots: [(-b + root) / (2 * a), (-b - root) / (2 * a)], complex: false }
}

export function beamDeflection(loadN: number, lengthM: number, youngModulusPa: number, inertiaM4: number) {
  if (![loadN, lengthM, youngModulusPa, inertiaM4].every(Number.isFinite)) {
    throw new Error('All beam values must be finite')
  }
  if ([loadN, lengthM, youngModulusPa, inertiaM4].some((value) => value <= 0)) {
    throw new Error('All beam values must be positive')
  }
  // Maximum deflection of a simply supported beam with a central point load.
  return (loadN * Math.pow(lengthM, 3)) / (48 * youngModulusPa * inertiaM4)
}

export function verifyTolerance(calculated: number, reference: number, tolerancePercent: number) {
  if (![calculated, reference, tolerancePercent].every(Number.isFinite)) {
    throw new Error('Verification values must be finite')
  }
  if (tolerancePercent < 0) throw new Error('Tolerance cannot be negative')
  const difference = Math.abs(calculated - reference)
  const percentError = reference === 0 ? (difference === 0 ? 0 : Infinity) : (difference / Math.abs(reference)) * 100
  return { difference, percentError, passed: percentError <= tolerancePercent }
}

export function evaluateExpression(expression: string): number {
  return evaluateScientificExpression(expression, 'RAD')
}

export type AngleMode = 'DEG' | 'RAD'

export function evaluateScientificExpression(expression: string, angleMode: AngleMode = 'RAD'): number {
  const text = expression
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/π/g, 'pi')
    .replace(/\s+/g, '')
  if (!text) throw new Error('Expression is empty')
  if (text.length > 500) throw new Error('Expression is too long')

  let position = 0
  const peek = () => text[position]

  const factorial = (value: number) => {
    if (!Number.isInteger(value) || value < 0) throw new Error('Factorial requires a non-negative integer')
    if (value > 170) throw new Error('Factorial is outside the numerical range')
    let result = 1
    for (let index = 2; index <= value; index++) {
      result *= index
      if (!Number.isFinite(result)) throw new Error('Numerical overflow')
    }
    return result
  }

  const parseNumber = (): number => {
    const start = position
    let decimalCount = 0
    while (/[0-9.]/.test(peek() ?? '') && position < text.length) {
      if (text[position] === '.') decimalCount++
      position++
    }
    if (position === start || decimalCount > 1) throw new Error('Invalid number')
    let numberText = text.slice(start, position)
    if (peek() === 'e' || peek() === 'E') {
      numberText += text[position]
      position++
      if (peek() === '+' || peek() === '-') {
        numberText += text[position]
        position++
      }
      const exponentStart = position
      while (/[0-9]/.test(peek() ?? '') && position < text.length) position++
      if (position === exponentStart) throw new Error('Invalid scientific notation')
      numberText += text.slice(exponentStart, position)
    }
    const value = Number(numberText)
    if (!Number.isFinite(value)) throw new Error('Invalid number')
    return value
  }

  const parseIdentifier = (): number => {
    const match = text.slice(position).match(/^[a-z]+/)
    if (!match) throw new Error('Unsupported expression')
    const name = match[0]
    position += name.length
    if (name === 'pi') return Math.PI
    if (name === 'e') return Math.E
    if (!peek() || peek() !== '(') throw new Error(`Unsupported identifier: ${name}`)
    position++
    const argument = parseSum()
    if (peek() !== ')') throw new Error('Missing closing parenthesis')
    position++
    let radians = argument
    if (angleMode === 'DEG' && ['sin', 'cos', 'tan', 'asin', 'acos', 'atan'].includes(name)) {
      if (['sin', 'cos', 'tan'].includes(name)) radians = argument * Math.PI / 180
    }
    let value: number
    switch (name) {
      case 'sqrt': value = argument < 0 ? NaN : Math.sqrt(argument); break
      case 'cbrt': value = Math.cbrt(argument); break
      case 'abs': value = Math.abs(argument); break
      case 'sin': value = Math.sin(radians); break
      case 'cos': value = Math.cos(radians); break
      case 'tan':
        value = Math.tan(radians)
        if (Math.abs(Math.cos(radians)) < 1e-12) throw new Error('Trigonometric domain error')
        break
      case 'asin':
        if (argument < -1 || argument > 1) throw new Error('Inverse trigonometric domain error')
        value = Math.asin(argument)
        if (angleMode === 'DEG') value *= 180 / Math.PI
        break
      case 'acos':
        if (argument < -1 || argument > 1) throw new Error('Inverse trigonometric domain error')
        value = Math.acos(argument)
        if (angleMode === 'DEG') value *= 180 / Math.PI
        break
      case 'atan':
        value = Math.atan(argument)
        if (angleMode === 'DEG') value *= 180 / Math.PI
        break
      case 'log': value = argument <= 0 ? NaN : Math.log10(argument); break
      case 'ln': value = argument <= 0 ? NaN : Math.log(argument); break
      case 'exp': value = Math.exp(argument); break
      case 'square': value = argument * argument; break
      case 'cube': value = argument * argument * argument; break
      case 'reciprocal': if (argument === 0) throw new Error('Division by zero'); value = 1 / argument; break
      case 'factorial': value = factorial(argument); break
      default: throw new Error(`Unsupported function: ${name}`)
    }
    if (Number.isNaN(value)) throw new Error('Domain error')
    if (!Number.isFinite(value)) throw new Error('Numerical overflow')
    return value
  }

  const parseFactor = (): number => {
    if (peek() === '+') { position++; return parseFactor() }
    if (peek() === '-') { position++; return -parseFactor() }
    if (peek() === '(') {
      position++
      const value = parseSum()
      if (peek() !== ')') throw new Error('Missing closing parenthesis')
      position++
      return value
    }
    if (/[a-z]/.test(peek() ?? '')) return parseIdentifier()
    if (/[0-9.]/.test(peek() ?? '')) return parseNumber()
    throw new Error('Unsupported expression')
  }

  const parsePostfix = (): number => {
    let value = parseFactor()
    while (peek() === '!' || peek() === '%') {
      if (peek() === '!') {
        position++
        value = factorial(value)
      } else {
        position++
        value /= 100
      }
    }
    return value
  }

  const parsePower = (): number => {
    let value = parsePostfix()
    if (peek() === '^') {
      position++
      const exponent = parsePower()
      value = Math.pow(value, exponent)
      if (!Number.isFinite(value)) throw new Error('Numerical overflow')
    }
    return value
  }

  const parseTerm = (): number => {
    let value = parsePower()
    while (peek() === '*' || peek() === '/' || peek() === '(' || /[a-z]/.test(peek() ?? '') || peek() === 'p' || peek() === 'e') {
      if (peek() === '*' || peek() === '/') {
        const operator = peek()
        position++
        const right = parsePower()
        if (operator === '/' && right === 0) throw new Error('Division by zero')
        value = operator === '*' ? value * right : value / right
      } else {
        const right = parsePower()
        value *= right
      }
      if (!Number.isFinite(value)) throw new Error('Numerical overflow')
    }
    return value
  }
  const parseSum = (): number => {
    let value = parseTerm()
    while (peek() === '+' || peek() === '-') {
      const operator = peek()
      position++
      const right = parseTerm()
      value = operator === '+' ? value + right : value - right
    }
    return value
  }

  const result = parseSum()
  if (position !== text.length) throw new Error('Unsupported expression')
  if (!Number.isFinite(result)) throw new Error('Numerical result is outside the finite range')
  return result
}
