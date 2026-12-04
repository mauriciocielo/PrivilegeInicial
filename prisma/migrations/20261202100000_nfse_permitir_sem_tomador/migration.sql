-- Libera, por empresa, a NFS-e para consumidor não identificado (DPS sem tomador).
ALTER TABLE "NfseConfig" ADD COLUMN "permitirSemTomador" BOOLEAN NOT NULL DEFAULT false;
