let hostZ = 10

export function nextHostZ(): number {
  hostZ += 1
  if (hostZ > 30) hostZ = 11
  return hostZ
}
