# CalendarLogSearchV1Response


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**items** | [**Array&lt;CalendarLogV1&gt;**](CalendarLogV1.md) |  | [default to undefined]
**nextCursor** | **string** | Opaque cursor for the next page, or &#x60;null&#x60; on the final page. | [default to undefined]
**asOf** | **string** | Snapshot watermark every page of this chain is bound to. | [default to undefined]
**unreadCount** | **number** | Present only on a request that carries &#x60;unreadSince&#x60; and no &#x60;cursor&#x60;. | [optional] [default to undefined]

## Example

```typescript
import { CalendarLogSearchV1Response } from './api';

const instance: CalendarLogSearchV1Response = {
    items,
    nextCursor,
    asOf,
    unreadCount,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
