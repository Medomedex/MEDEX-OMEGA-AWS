import { describe, expect, it } from 'vitest'
import { beamDeflection, convert, evaluateExpression, evaluateScientificExpression, quadratic, verifyTolerance } from './engine'

describe('unit conversion', () => {
  it('converts force values within the same dimensional family', () => {
    expect(convert(12.5, 'kN', 'N')).toBe(12500)
  })

  it('rejects incompatible dimensional families', () => {
    expect(() => convert(1, 'm', 'N')).toThrow('Incompatible unit families')
  })

  it('rejects unknown units', () => {
    expect(() => convert(1, 'kg', 'N')).toThrow('Unknown unit')
  })

  it('rejects non-finite values', () => {
    expect(() => convert(Number.NaN, 'm', 'mm')).toThrow('Value must be finite')
  })

  it('converts length and pressure with accurate factors', () => {
    expect(convert(12, 'in', 'mm')).toBeCloseTo(304.8, 10)
    expect(convert(2, 'MPa', 'kPa')).toBe(2000)
  })
})

describe('mathematical engine', () => {
  it('returns real roots for a solvable quadratic', () => {
    expect(quadratic(1, -5, 6).roots).toEqual([3, 2])
  })

  it('returns no real roots for a negative discriminant', () => {
    const result = quadratic(1, 0, 1)
    expect(result.complex).toBe(true)
    expect(result.roots).toEqual([])
  })

  it('rejects a zero quadratic coefficient', () => {
    expect(() => quadratic(0, 2, 1)).toThrow('A coefficient must be non-zero')
  })

  it('rejects non-finite coefficients', () => {
    expect(() => quadratic(Number.POSITIVE_INFINITY, 1, 1)).toThrow('Coefficients must be finite')
  })

  it('calculates central beam deflection', () => {
    const result = beamDeflection(5000, 4, 200000000000, 0.0001)
    expect(result).toBeCloseTo(0.0003333333333333333, 14)
  })

  it('rejects zero and negative beam inputs', () => {
    expect(() => beamDeflection(0, 4, 200e9, 0.0001)).toThrow('All beam values must be positive')
    expect(() => beamDeflection(5000, -4, 200e9, 0.0001)).toThrow('All beam values must be positive')
  })

  it('rejects non-finite beam inputs', () => {
    expect(() => beamDeflection(Number.NaN, 4, 200e9, 0.0001)).toThrow('All beam values must be finite')
  })
})

describe('result verification', () => {
  it('passes values within tolerance', () => {
    expect(verifyTolerance(12.5, 12.48, 1).passed).toBe(true)
  })

  it('fails values outside tolerance', () => {
    expect(verifyTolerance(15, 12.48, 1).passed).toBe(false)
  })

  it('treats identical zero references as exact matches', () => {
    expect(verifyTolerance(0, 0, 0)).toEqual({ difference: 0, percentError: 0, passed: true })
  })

  it('rejects non-zero values compared with a zero reference', () => {
    expect(verifyTolerance(0.1, 0, 1).percentError).toBe(Infinity)
  })

  it('rejects negative tolerance', () => {
    expect(() => verifyTolerance(12.5, 12.48, -1)).toThrow('Tolerance cannot be negative')
  })

  it('rejects non-finite verification values', () => {
    expect(() => verifyTolerance(Number.NaN, 12.48, 1)).toThrow('Verification values must be finite')
  })
})

describe('safe engineering calculator', () => {
  it('evaluates precedence and parentheses accurately', () => {
    expect(evaluateExpression('2 + 3 * 4')).toBe(14)
    expect(evaluateExpression('(2 + 3) * 4')).toBe(20)
  })

  it('supports decimals and unary signs', () => {
    expect(evaluateExpression('-12.5 + 2.5')).toBe(-10)
  })

  it('rejects division by zero', () => {
    expect(() => evaluateExpression('10 / (5 - 5)')).toThrow('Division by zero')
  })

  it('rejects malformed and unsupported expressions', () => {
    expect(() => evaluateExpression('')).toThrow('Expression is empty')
    expect(() => evaluateExpression('(2 + 3')).toThrow('Missing closing parenthesis')
    expect(evaluateExpression('2 ^ 3')).toBe(8)
    expect(() => evaluateExpression('alert(1)')).toThrow('Unsupported')
  })

  it('rejects overly long expressions', () => {
    expect(() => evaluateExpression('1+'.repeat(251))).toThrow('Expression is too long')
  })
})

describe('scientific calculator', () => {
  it('evaluates square and cube roots', () => {
    expect(evaluateScientificExpression('sqrt(81)')).toBe(9)
    expect(evaluateScientificExpression('cbrt(27)')).toBe(3)
  })

  it('evaluates powers and reciprocal', () => {
    expect(evaluateScientificExpression('2^10')).toBe(1024)
    expect(evaluateScientificExpression('square(12)')).toBe(144)
    expect(evaluateScientificExpression('reciprocal(4)')).toBe(0.25)
  })

  it('evaluates trigonometry in degrees and radians', () => {
    expect(evaluateScientificExpression('sin(30)', 'DEG')).toBeCloseTo(0.5, 12)
    expect(evaluateScientificExpression('cos(pi)', 'RAD')).toBeCloseTo(-1, 12)
  })

  it('evaluates inverse trigonometry', () => {
    expect(evaluateScientificExpression('asin(0.5)', 'DEG')).toBeCloseTo(30, 12)
    expect(evaluateScientificExpression('atan(1)', 'DEG')).toBeCloseTo(45, 12)
  })

  it('evaluates logarithms and exponential functions', () => {
    expect(evaluateScientificExpression('log(100)')).toBe(2)
    expect(evaluateScientificExpression('ln(e)')).toBeCloseTo(1, 12)
    expect(evaluateScientificExpression('exp(1)')).toBeCloseTo(Math.E, 12)
  })

  it('evaluates percentages, factorial and scientific notation', () => {
    expect(evaluateScientificExpression('50%')).toBe(0.5)
    expect(evaluateScientificExpression('5!')).toBe(120)
    expect(evaluateScientificExpression('1.5e3')).toBe(1500)
  })

  it('rejects invalid factorial and logarithmic domains', () => {
    expect(() => evaluateScientificExpression('(-1)!')).toThrow('Factorial requires')
    expect(() => evaluateScientificExpression('ln(0)')).toThrow('Domain error')
  })

  it('rejects inverse trig domain and overflow', () => {
    expect(() => evaluateScientificExpression('asin(2)')).toThrow('Inverse trigonometric domain error')
    expect(() => evaluateScientificExpression('10^10000')).toThrow('Numerical overflow')
  })
})
