// Only bundled into the loopback server. No HTTP identity headers are trusted.
const localUser={userId:'local',displayName:'Local owner'}
export async function getChatGPTUser(){return localUser}
export function isDashboardOwner(user:unknown){return user===localUser}
