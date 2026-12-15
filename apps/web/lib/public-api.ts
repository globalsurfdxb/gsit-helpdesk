import { createPublicClientUpdateClient, createPublicOnboardingClient } from '@helpdesk/api';
import { API_URL } from './api-url';

/**
 * Clients for the public onboarding and details-update forms. They have no access to the agent
 * session: no token is read or sent, and each can only load and submit its form for the link's token.
 */
export const publicOnboarding = createPublicOnboardingClient({ baseUrl: API_URL });
export const publicClientUpdate = createPublicClientUpdateClient({ baseUrl: API_URL });
