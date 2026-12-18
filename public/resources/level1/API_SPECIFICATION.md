# API Contract — Customer Spend Insights

## Endpoint
`GET /api/v1/customers/top-spenders`

## Query parameters
| Parameter | Type | Required | Default | Validation |
|---|---|---:|---:|---|
| `minTotal` | decimal number | No | `10000` | Must be finite and >= 0 |

## Success response
HTTP `200 OK`, `Content-Type: application/json`

```json
{
  "results": [
    {
      "customerId": "C101",
      "totalTransactionValue": 15400.00,
      "completedTransactionCount": 3
    }
  ],
  "meta": {
    "minTotal": 10000.00,
    "resultCount": 1
  }
}
```

### Response rules
- `results` is always an array, including when empty.
- `customerId` is a string.
- `totalTransactionValue` is a JSON number with at most two decimal places.
- `completedTransactionCount` is an integer.
- `meta.minTotal` is the threshold actually used.
- `meta.resultCount` equals the number of elements in `results`.
- Results are sorted by total descending, then customer ID ascending.
- Do not include customer names, emails, city, or transaction IDs.

## Error responses
Invalid values such as `?minTotal=-1`, `?minTotal=abc`, `?minTotal=NaN`, or `?minTotal=` should return HTTP `400`.

```json
{
  "error": {
    "code": "INVALID_MIN_TOTAL",
    "message": "minTotal must be a finite number greater than or equal to 0."
  }
}
```

## Example calls
- Default threshold: `GET /api/v1/customers/top-spenders`
- Explicit threshold: `GET /api/v1/customers/top-spenders?minTotal=5000`
- Zero threshold: `GET /api/v1/customers/top-spenders?minTotal=0`
