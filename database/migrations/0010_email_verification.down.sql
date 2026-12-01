-- Reverts 0010. users.email_verified_at (from 0001) is kept, so confirmed addresses stay confirmed.
DROP TABLE IF EXISTS email_verifications;
