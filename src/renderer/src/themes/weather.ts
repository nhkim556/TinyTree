import { PIXEL_HEIGHT, PIXEL_WIDTH, type WeatherParticle, type WeatherState } from './types'

const MAX_PARTICLES = 48

export function createWeatherParticles(): WeatherParticle[] {
  const particles: WeatherParticle[] = []
  for (let i = 0; i < MAX_PARTICLES; i++) {
    particles.push({
      x: (i * 37) % PIXEL_WIDTH,
      y: (i * 29) % PIXEL_HEIGHT,
      speed: 0.16 + ((i * 13) % 10) * 0.025,
      phase: i * 0.7,
      size: i % 5 === 0 ? 2 : 1
    })
  }
  return particles
}

export function createWeatherState(randomFn: () => number = Math.random): WeatherState {
  const initialActive = randomFn() > 0.25
  const durationMs = initialActive
    ? 10_000 + randomFn() * 12_000
    : 6_000 + randomFn() * 8_000
  return {
    active: initialActive,
    alpha: initialActive ? 1 : 0,
    nextToggleMs: durationMs,
    lastFrameMs: 0
  }
}

export function stepWeatherState(
  weather: WeatherState,
  elapsedMs: number,
  randomFn: () => number = Math.random
): number {
  const dt = Math.max(0, Math.min(100, elapsedMs - weather.lastFrameMs))
  weather.lastFrameMs = elapsedMs

  if (elapsedMs >= weather.nextToggleMs) {
    weather.active = !weather.active
    const durationMs = weather.active
      ? 10_000 + randomFn() * 14_000
      : 6_000 + randomFn() * 10_000
    weather.nextToggleMs = elapsedMs + durationMs
  }

  const target = weather.active ? 1 : 0
  const rate = dt / 1800
  if (weather.alpha < target) {
    weather.alpha = Math.min(1, weather.alpha + rate)
  } else if (weather.alpha > target) {
    weather.alpha = Math.max(0, weather.alpha - rate)
  }

  return weather.alpha
}
