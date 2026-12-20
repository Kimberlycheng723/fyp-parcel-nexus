-- The "guard adds another parcel during a collection" feature was removed.
-- Extra parcels need a separate collection. Preserve historical audit records.
DROP TABLE IF EXISTS collection_parcel_requests;
