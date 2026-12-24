# SyncRefusal


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**field** | **string** | Null when the whole item is refused. | [default to undefined]
**reason** | **string** | Known today: too_long, invalid, unknown_field, unknown_kind, not_deletable, incomplete, calendar_not_found, too_many_calendars, account_full, record_too_large. A device treats another one like &#x60;invalid&#x60;. | [default to undefined]

## Example

```typescript
import { SyncRefusal } from './api';

const instance: SyncRefusal = {
    field,
    reason,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
