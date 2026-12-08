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

WebUI.verifyElementPresent(findTestObject('Page_Dashboard/section_KPI'), 60)

'Langkah 2 - Klik See more pada baris company yang diuji (didahului pencarian company agar barisnya tampil)'

WebUI.setText(findTestObject('Page_Dashboard/input_SearchCompanyPIC'), company_name)

WebUI.delay(4)

WebUI.click(findTestObject('Page_Dashboard/btn_SeeMore_byCompanyName', [('companyName') : company_name]))

WebUI.verifyElementPresent(findTestObject('Page_Dashboard/txt_CompanyDetails_byName', [('companyName') : company_name]), 30)

'Langkah 3 - Klik tombol Open External Detail'

WebUI.click(findTestObject('Page_Dashboard/btn_OpenExternalDetail'))

WebUI.verifyElementPresent(findTestObject('Page_CustomerDetail/heading_CompanyName_byName', [('companyName') : company_name]), 30)

WebUI.verifyMatch(WebUI.getUrl(), '.*/dashboard/company-list/.+', true)

WebUI.verifyElementPresent(findTestObject('Page_CustomerDetail/txt_CompanyProfile'), 10)

WebUI.delay(4)

WebUI.closeBrowser()

