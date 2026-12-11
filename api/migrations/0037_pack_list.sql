-- A farm marks each bag packed on their stand. Shoppers never see this.
ALTER TABLE order_farms ADD COLUMN packed INTEGER NOT NULL DEFAULT 0;
