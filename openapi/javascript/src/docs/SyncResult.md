# SyncResult


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**id** | **string** | The id of the change. | [default to undefined]
**status** | **string** | &#x60;older&#x60;: every field was changed later elsewhere, and those values stay, or the task of a deletion with &#x60;withEvent&#x60; was moved later, and it stays. &#x60;gone&#x60;: the item is deleted. &#x60;merged&#x60;: this calendar is already in the account, under the id &#x60;into&#x60;. | [default to undefined]
**version** | **number** | With &#x60;ok&#x60;, &#x60;older&#x60; (the value that stays) and &#x60;gone&#x60; (the deletion). | [optional] [default to undefined]
**older** | **Array&lt;string&gt;** | With &#x60;ok&#x60; and &#x60;merged&#x60;, for a change of several fields: the names of those where the value of the account stays. | [optional] [default to undefined]
**into** | **string** | Only with &#x60;merged&#x60;. | [optional] [default to undefined]
**refused** | [**Array&lt;SyncRefusal&gt;**](SyncRefusal.md) | With &#x60;refused&#x60;. Also with &#x60;ok&#x60;, &#x60;older&#x60; and &#x60;merged&#x60;, for the fields that were left out. | [optional] [default to undefined]

## Example

```typescript
import { SyncResult } from './api';

const instance: SyncResult = {
    id,
    status,
    version,
    older,
    into,
    refused,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
