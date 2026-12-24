# SyncAnswer


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**epoch** | **string** |  | [default to undefined]
**restart** | **boolean** | The device is not at a place this server knows. Nothing was applied, and it downloads from position 0. | [default to undefined]
**restores** | [**Array&lt;SyncRestore&gt;**](SyncRestore.md) | The oldest first. Filled with &#x60;restart&#x60; and on the first page from position 0, null otherwise. | [default to undefined]
**results** | [**Array&lt;SyncResult&gt;**](SyncResult.md) | In the order of the changes sent. When the page is full it stops before the last one, with &#x60;more&#x60;: the changes without a result were not applied. | [default to undefined]
**records** | [**Array&lt;SyncRecord&gt;**](SyncRecord.md) | One page above the position of the device, and the present state of the item of each change that was repeated, &#x60;older&#x60;, &#x60;gone&#x60; or &#x60;merged&#x60;. | [default to undefined]
**position** | **number** | Where the next request starts. A record that is there because of a change may have a higher version. | [default to undefined]
**more** | **boolean** | Another page is waiting. | [default to undefined]
**count** | **number** | How many live records the account holds. Null while &#x60;more&#x60; is true and with &#x60;restart&#x60;. | [default to undefined]

## Example

```typescript
import { SyncAnswer } from './api';

const instance: SyncAnswer = {
    epoch,
    restart,
    restores,
    results,
    records,
    position,
    more,
    count,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
