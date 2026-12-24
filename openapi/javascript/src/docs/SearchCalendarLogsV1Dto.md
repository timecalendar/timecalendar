# SearchCalendarLogsV1Dto


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**limit** | **number** | Page size, 1–100. Defaults to 50. | [optional] [default to 50]
**tokens** | **Array&lt;string&gt;** | Calendar tokens to read. Duplicates are collapsed; at most 100 unique. | [default to undefined]
**cursor** | **string** | Opaque cursor from a previous page\&#39;s &#x60;nextCursor&#x60;. Omit for the newest page. | [optional] [default to undefined]
**unreadSince** | **string** | ISO-8601 read watermark. When supplied without a &#x60;cursor&#x60;, the response carries &#x60;unreadCount&#x60;. | [optional] [default to undefined]

## Example

```typescript
import { SearchCalendarLogsV1Dto } from './api';

const instance: SearchCalendarLogsV1Dto = {
    limit,
    tokens,
    cursor,
    unreadSince,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
