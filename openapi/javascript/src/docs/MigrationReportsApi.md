# MigrationReportsApi

All URIs are relative to *http://localhost*

|Method | HTTP request | Description|
|------------- | ------------- | -------------|
|[**migrationReportControllerAccept**](#migrationreportcontrolleraccept) | **POST** /v1/migration-reports | Submit a data migration report|

# **migrationReportControllerAccept**
> CreateMigrationReportRepDto migrationReportControllerAccept(createMigrationReportDto)


### Example

```typescript
import {
    MigrationReportsApi,
    Configuration,
    CreateMigrationReportDto
} from './api';

const configuration = new Configuration();
const apiInstance = new MigrationReportsApi(configuration);

let createMigrationReportDto: CreateMigrationReportDto; //

const { status, data } = await apiInstance.migrationReportControllerAccept(
    createMigrationReportDto
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **createMigrationReportDto** | **CreateMigrationReportDto**|  | |


### Return type

**CreateMigrationReportRepDto**

### Authorization

No authorization required

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** |  |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

