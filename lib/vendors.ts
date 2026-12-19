export const vendors = ["Okta/Auth0", "Microsoft Entra External ID", "Ping Identity", "FusionAuth", "Entrust", "Thales", "LoginRadius", "Ory", "Strivacity", "IBM", "Descope", "AWS Cognito", "WSO2", "SecureAuth", "NetIQ", "Keycloak", "Transmit Security", "1Kosmos"];

export const comparisonVendors = [...vendors].sort((a, b) =>
  a.localeCompare(b, "en", { sensitivity: "base" })
);
