import static com.kms.katalon.core.checkpoint.CheckpointFactory.findCheckpoint
import static com.kms.katalon.core.testcase.TestCaseFactory.findTestCase
import static com.kms.katalon.core.testdata.TestDataFactory.findTestData
import static com.kms.katalon.core.testobject.ObjectRepository.findTestObject
import static com.kms.katalon.core.testobject.ObjectRepository.findWindowsObject
import com.kms.katalon.core.checkpoint.Checkpoint as Checkpoint
import com.kms.katalon.core.cucumber.keyword.CucumberBuiltinKeywords as CucumberKW
import com.kms.katalon.core.mobile.keyword.MobileBuiltInKeywords as Mobile
import com.kms.katalon.core.model.FailureHandling as FailureHandling
import com.kms.katalon.core.testcase.TestCase as TestCase
import com.kms.katalon.core.testdata.TestData as TestData
import com.kms.katalon.core.testng.keyword.TestNGBuiltinKeywords as TestNGKW
import com.kms.katalon.core.testobject.TestObject as TestObject
import com.kms.katalon.core.webservice.keyword.WSBuiltInKeywords as WS
import com.kms.katalon.core.webui.keyword.WebUiBuiltInKeywords as WebUI
import com.kms.katalon.core.windows.keyword.WindowsBuiltinKeywords as Windows
import internal.GlobalVariable as GlobalVariable
import org.openqa.selenium.Keys as Keys

'Langkah 1 - Lakukan login sebagai Sales Executive'
WebUI.openBrowser('')

WebUI.navigateToUrl(GlobalVariable.url_andima)

WebUI.setText(findTestObject('Page_Login/input_Email'), GlobalVariable.se_email_samuel)

WebUI.setText(findTestObject('Page_Login/input_Password'), GlobalVariable.se_password_samuel)

WebUI.click(findTestObject('Page_Login/btn_Login'))

WebUI.verifyElementPresent(findTestObject('Page_Login/msg_LoginSuccessful'), 15)

'Langkah 2 - Masuk ke halaman Customer List'
WebUI.click(findTestObject('Sidebar/menu_CustomerList'))

WebUI.verifyElementPresent(findTestObject('Page_CustomerList/input_SearchCompany'), 60)

'Langkah 3 - Masukkan kata kunci pada kolom Search Company, Code, PIC or Phone...'
WebUI.setText(findTestObject('Page_CustomerList/input_SearchCompany'), kata_kunci)

WebUI.delay(4)

WebUI.verifyElementPresent(findTestObject('Page_CustomerList/row_Company_byName', [('companyName') : company_hasil_cari]), 
    20)

'Langkah 4 - Masukkan kata kunci yang sama dengan huruf besar'
WebUI.setText(findTestObject('Page_CustomerList/input_SearchCompany'), kata_kunci_huruf_besar)

WebUI.delay(4)

WebUI.verifyElementPresent(findTestObject('Page_CustomerList/row_Company_byName', [('companyName') : company_hasil_cari]), 
    20)

'Langkah 5 - Masukkan Company Code pada kolom Search Company, Code, PIC or Phone...'

WebUI.setText(findTestObject('Page_CustomerList/input_SearchCompany'), kode_company)

WebUI.delay(4)

WebUI.verifyElementPresent(findTestObject('Page_CustomerList/row_Company_byName', [('companyName') : company_hasil_cari]), 20)

'Langkah 6 - Masukkan nama PIC pada kolom pencarian'

WebUI.setText(findTestObject('Page_CustomerList/input_SearchCompany'), nama_pic)

WebUI.delay(4)

WebUI.verifyElementPresent(findTestObject('Page_CustomerList/row_Company_byName', [('companyName') : company_hasil_cari]), 20)

'Langkah 7 - Masukkan nomor telepon PIC pada kolom pencarian'

WebUI.setText(findTestObject('Page_CustomerList/input_SearchCompany'), nomor_telepon)

WebUI.delay(4)

WebUI.verifyElementPresent(findTestObject('Page_CustomerList/row_Company_byName', [('companyName') : company_hasil_cari]), 20)

WebUI.delay(4)

WebUI.closeBrowser()

