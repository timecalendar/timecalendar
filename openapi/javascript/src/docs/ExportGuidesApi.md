# ExportGuidesApi

All URIs are relative to *http://localhost*

|Method | HTTP request | Description|
|------------- | ------------- | -------------|
|[**exportGuideV1ControllerFindCatalogue**](#exportguidev1controllerfindcatalogue) | **GET** /v1/export-guides | Get an active or retained export-guide catalogue|

# **exportGuideV1ControllerFindCatalogue**
> ExportGuideCatalogueV1Dto exportGuideV1ControllerFindCatalogue()


### Example

```typescript
import {
    ExportGuidesApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new ExportGuidesApi(configuration);

let locale: 'fr' | 'en'; // (default to undefined)
let clientSchema: 1; // (default to undefined)
let catalogueVersion: string; // (optional) (default to undefined)
let ifNoneMatch: string; // (optional) (default to undefined)

const { status, data } = await apiInstance.exportGuideV1ControllerFindCatalogue(
    locale,
    clientSchema,
    catalogueVersion,
    ifNoneMatch
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **locale** | [**&#39;fr&#39; | &#39;en&#39;**]**Array<&#39;fr&#39; &#124; &#39;en&#39;>** |  | defaults to undefined|
| **clientSchema** | [**1**]**Array<1>** |  | defaults to undefined|
| **catalogueVersion** | [**string**] |  | (optional) defaults to undefined|
| **ifNoneMatch** | [**string**] |  | (optional) defaults to undefined|


### Return type

**ExportGuideCatalogueV1Dto**

### Authorization

No authorization required

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** |  |  * ETag - Strong validator for the exact representation <br>  * Content-Language -  <br>  |
|**304** | The exact strong validator matched; response has no body |  * ETag - Strong validator for the exact representation <br>  * Content-Language -  <br>  |
|**400** |  |  -  |
|**404** |  |  -  |
|**503** |  |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

