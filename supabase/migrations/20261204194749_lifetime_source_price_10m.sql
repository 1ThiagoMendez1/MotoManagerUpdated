BEGIN;
-- New purchases cost COP 10,000,000. Preserve all previously issued quotes
-- and provider transactions at their original immutable amount.
ALTER TABLE motomanager_private.lifetime_source_checkouts
  DROP CONSTRAINT lifetime_source_checkouts_amount_in_cents_check,
  ALTER COLUMN amount_in_cents SET DEFAULT 1000000000,
  ADD CONSTRAINT lifetime_source_checkouts_amount_in_cents_check
    CHECK (amount_in_cents IN (1000000000,2500000000));
CREATE OR REPLACE FUNCTION public.lifetime_source_checkout(p_action text,p_data jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE c motomanager_private.lifetime_source_checkouts; incoming_status text;
BEGIN
  IF p_action='create' THEN
    IF coalesce(p_data->>'browserHash','') !~ '^[a-f0-9]{64}$' OR coalesce(p_data->>'requestHash','') !~ '^[a-f0-9]{64}$'
      OR p_data->>'privacy' IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION 'Invalid checkout request' USING ERRCODE='22023';
    END IF;
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lifetime-ip:'||(p_data->>'requestHash'),0));
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lifetime-browser:'||(p_data->>'browserHash'),0));
    -- An approved or pending purchase never offers another payment on refresh.
    SELECT * INTO c FROM motomanager_private.lifetime_source_checkouts
      WHERE browser_hash=p_data->>'browserHash' AND
        (status IN ('APPROVED','PENDING') OR (status='CREATED' AND amount_in_cents=1000000000 AND created_at>now()-interval '15 minutes'
          AND customer_name=p_data->>'name' AND customer_email=lower(trim(p_data->>'email'))
          AND customer_phone=p_data->>'phone' AND company=coalesce(p_data->>'company','')))
      ORDER BY (status='APPROVED') DESC,created_at DESC LIMIT 1;
    IF FOUND THEN RETURN to_jsonb(c); END IF;
    IF (SELECT count(*) FROM motomanager_private.lifetime_source_checkouts
      WHERE request_hash=p_data->>'requestHash' AND created_at>now()-interval '1 hour')>=20 OR
      (SELECT count(*) FROM motomanager_private.lifetime_source_checkouts
      WHERE browser_hash=p_data->>'browserHash' AND created_at>now()-interval '10 minutes')>=5 THEN
      RETURN jsonb_build_object('error','limited');
    END IF;
    INSERT INTO motomanager_private.lifetime_source_checkouts(reference,browser_hash,request_hash,customer_name,customer_email,customer_phone,company)
      VALUES(p_data->>'reference',p_data->>'browserHash',p_data->>'requestHash',p_data->>'name',
        lower(trim(p_data->>'email')),p_data->>'phone',coalesce(p_data->>'company','')) RETURNING * INTO c;
    RETURN to_jsonb(c);
  ELSIF p_action='get' THEN
    SELECT * INTO c FROM motomanager_private.lifetime_source_checkouts
      WHERE reference=p_data->>'reference' AND browser_hash=p_data->>'browserHash';
    IF NOT FOUND THEN RETURN NULL; END IF;
    RETURN to_jsonb(c);
  ELSIF p_action='check' THEN
    UPDATE motomanager_private.lifetime_source_checkouts SET last_checked_at=now()
      WHERE reference=p_data->>'reference' AND browser_hash=p_data->>'browserHash'
        AND (last_checked_at IS NULL OR last_checked_at<now()-interval '10 seconds') RETURNING * INTO c;
    IF NOT FOUND THEN RETURN NULL; END IF;
    RETURN to_jsonb(c);
  ELSIF p_action='apply' THEN
    SELECT * INTO c FROM motomanager_private.lifetime_source_checkouts WHERE reference=p_data->>'reference' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Unknown lifetime purchase' USING ERRCODE='22023'; END IF;
    incoming_status=p_data->>'status';
    IF coalesce(p_data->>'transactionId','') !~ '^[a-zA-Z0-9-]{1,150}$' OR incoming_status IS NULL OR
      incoming_status NOT IN ('PENDING','APPROVED','DECLINED','ERROR','VOIDED') OR
      (p_data->>'amountInCents')::bigint IS DISTINCT FROM c.amount_in_cents OR
      p_data->>'currency' IS DISTINCT FROM c.currency OR
      lower(trim(p_data->>'email')) IS DISTINCT FROM c.customer_email THEN
      RAISE EXCEPTION 'Payment does not match lifetime purchase' USING ERRCODE='22023';
    END IF;
    IF c.transaction_id IS NOT NULL AND c.transaction_id IS DISTINCT FROM p_data->>'transactionId' THEN
      RAISE EXCEPTION 'Lifetime purchase belongs to another transaction' USING ERRCODE='23505';
    END IF;
    IF c.status='APPROVED' OR (incoming_status='PENDING' AND c.status IN ('DECLINED','ERROR','VOIDED')) THEN RETURN to_jsonb(c); END IF;
    UPDATE motomanager_private.lifetime_source_checkouts SET status=incoming_status,
      transaction_id=p_data->>'transactionId',payment_method_type=p_data->>'method',
      paid_at=CASE WHEN incoming_status='APPROVED' THEN coalesce(paid_at,now()) ELSE paid_at END,updated_at=now()
      WHERE reference=c.reference RETURNING * INTO c;
    -- No workshop subscription, trial, account, or source delivery is activated.
    RETURN to_jsonb(c);
  ELSIF p_action='list' THEN
    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(rows) ORDER BY rows.created_at DESC),'[]'::jsonb)
      FROM (SELECT reference,customer_name,customer_email,customer_phone,company,amount_in_cents,currency,status,
        transaction_id,payment_method_type,paid_at,created_at FROM motomanager_private.lifetime_source_checkouts
        ORDER BY created_at DESC LIMIT 500) rows);
  END IF;
  RAISE EXCEPTION 'Unknown lifetime action' USING ERRCODE='22023';
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
