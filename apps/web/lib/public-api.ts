import { createPublicOnboardingClient } from '@helpdesk/api';
import { API_URL } from './api-url';

/**
 * Client for the public onboarding form. It has no access to the agent session: no token is read or
 * sent, and it can only load and submit the form for the link's token.
 */
export const publicOnboarding = createPublicOnboardingClient({ baseUrl: API_URL });
