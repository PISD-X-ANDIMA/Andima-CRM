
/**
 * This class is generated automatically by Katalon Studio and should not be modified or deleted.
 */

import com.kms.katalon.core.testobject.TestObject

import java.lang.String



def static "crm.FormHelper.setDate"(
    	TestObject dateInput	
     , 	String tanggal	) {
    (new crm.FormHelper()).setDate(
        	dateInput
         , 	tanggal)
}


def static "crm.DownloadHelper.verifyFileDownloaded"(
    	String extension	
     , 	int timeoutSeconds	) {
    (new crm.DownloadHelper()).verifyFileDownloaded(
        	extension
         , 	timeoutSeconds)
}


def static "crm.WindowHelper.verifyJumlahJendela"(
    	int jumlahDiharapkan	
     , 	int timeoutSeconds	) {
    (new crm.WindowHelper()).verifyJumlahJendela(
        	jumlahDiharapkan
         , 	timeoutSeconds)
}
