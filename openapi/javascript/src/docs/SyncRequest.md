# SyncRequest


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**account** | **string** | The account this device holds. When it is not the one of the token, the answer is &#x60;OTHER_ACCOUNT&#x60; and nothing is read. | [default to undefined]
**epoch** | **string** | Null only with position 0. | [default to undefined]
**position** | **number** | The position of the last page applied. 0 downloads everything. | [default to undefined]
**sentAt** | **string** | The time shown by the device now. | [default to undefined]
**format** | **number** |  | [default to undefined]
**changes** | [**Array&lt;SyncChange&gt;**](SyncChange.md) | In the order of the edits. Empty to download only. | [default to undefined]

## Example

```typescript
import { SyncRequest } from './api';

const instance: SyncRequest = {
    account,
    epoch,
    position,
    sentAt,
    format,
    changes,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
