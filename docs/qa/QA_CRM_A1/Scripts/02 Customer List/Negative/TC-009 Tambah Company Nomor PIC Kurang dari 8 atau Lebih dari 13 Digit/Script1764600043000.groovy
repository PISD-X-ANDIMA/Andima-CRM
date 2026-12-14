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

'Langkah 3 - Klik tombol + Add Company'

WebUI.click(findTestObject('Page_CustomerList/btn_AddCompany'))

WebUI.verifyElementPresent(findTestObject('Page_CustomerList/heading_AddCompany'), 10)

'Langkah 4 - Masukkan Company Name'

WebUI.setText(findTestObject('Page_CustomerList/input_CompanyName'), add_company_name)

'Langkah 5 - Masukkan PIC Name'

WebUI.setText(findTestObject('Page_CustomerList/input_PICName'), add_pic_name)

'Langkah 6 - Pilih kode negara PIC Phone Number'

WebUI.selectOptionByLabel(findTestObject('Page_CustomerList/select_KodeNegaraTelepon'), add_kode_negara, false)

'Langkah 7 - Masukkan PIC Phone Number 7 digit'

WebUI.setText(findTestObject('Page_CustomerList/input_PICPhoneNumber'), pic_phone_7_digit)

'Langkah 8 - Masukkan Address'

WebUI.setText(findTestObject('Page_CustomerList/textarea_Address'), add_address)

'Langkah 9 - Klik tombol Add Company'

WebUI.click(findTestObject('Page_CustomerList/btn_Submit_FormCompany'))

WebUI.verifyElementPresent(findTestObject('Page_CustomerList/msg_PICPhoneInvalid'), 10)

WebUI.verifyElementPresent(findTestObject('Page_CustomerList/heading_AddCompany'), 5)

'Langkah 10 - Ganti PIC Phone Number dengan nomor 14 digit'

WebUI.setText(findTestObject('Page_CustomerList/input_PICPhoneNumber'), pic_phone_14_digit)

WebUI.verifyElementAttributeValue(findTestObject('Page_CustomerList/input_PICPhoneNumber'), 'value', pic_phone_13_digit, 5)

WebUI.verifyElementPresent(findTestObject('Page_CustomerList/heading_AddCompany'), 5)

WebUI.delay(4)

WebUI.closeBrowser()

