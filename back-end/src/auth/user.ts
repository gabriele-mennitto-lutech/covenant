/** Ruoli applicativi di Covenant: `admin` scrive, `readonly` consulta. */
export type AppRole = 'admin' | 'readonly';

/** Identita' autenticata, indipendente dalla sorgente (LDAP/AD o account locale). */
export interface AppUser {
    username: string;
    role: AppRole;
}
