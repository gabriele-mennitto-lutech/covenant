import type { AppUser } from '../auth/user';

declare global {
    namespace Express {
        interface Request {
            user?: AppUser;
            authToken?: string;
        }
    }
}

export {};
