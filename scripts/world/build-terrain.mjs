/**
 * 무대의 지형 자료를 만든다. 사용법: node scripts/world/build-terrain.mjs [gwangalli|village|jeju] [--preview]
 *
 * public/world/<무대>/height.bin   16비트 높이. 이웃과의 차이를 저장하고 gzip으로 압축했다.
 * public/world/<무대>/ao.webp      주변광 차폐(512 x 512)
 * public/world/<무대>/masks.webp   R = 모래, G = 바위, B = 눈 (나머지는 풀, R과 G가 모두 크면 포장된 곳, R과 B가 모두 크면 논)
 * public/world/<무대>/extra.webp   R = 해가 뜨는 쪽 지평선의 각도, G = 숲 바닥, B = 풀이 자라는 정도(0..0.5 마른풀, 0.55..1 갈대)
 * public/world/<무대>/world.json   도로, 식생, 장애물
 */
const id = process.argv.slice(2).find((arg) => !arg.startsWith('--')) ?? process.env.WORLD_MAP ?? 'gwangalli';
if (!['gwangalli', 'village', 'jeju'].includes(id)) throw new Error(`모르는 무대입니다: ${id}`);
process.env.WORLD_MAP = id;
await import(`./terrain/${id}.mjs`);
