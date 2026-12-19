// Only call with identity returned by getChatGPTUser from trusted Sites headers.
// Sites account IDs and the authenticated subject ID are different namespaces.
export function isDashboardOwner(user: {userId: string; email: string} | null | undefined): boolean {
 return !!user?.userId && user.email.trim().toLowerCase() === 'acser@yahoo.com';
}
