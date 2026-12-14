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

'Langkah 2 - Masuk ke halaman Meeting Schedule'
WebUI.click(findTestObject('Sidebar/menu_MeetingSchedule'))
WebUI.verifyElementPresent(findTestObject('Page_MeetingSchedule/btn_CreateMeeting'), 60)

'Langkah 3 - Klik tombol + Create Meeting'
WebUI.click(findTestObject('Page_MeetingSchedule/btn_CreateMeeting'))
WebUI.verifyElementPresent(findTestObject('Page_MeetingSchedule/heading_CreateMeeting'), 10)

'Langkah 4 - Pilih Company'
WebUI.selectOptionByLabel(findTestObject('Page_MeetingSchedule/select_Company'), meeting_company, false)
WebUI.verifyElementAttributeValue(findTestObject('Page_MeetingSchedule/input_PICName'), 'value', meeting_pic_name, 5)

'Langkah 5 - Masukkan Date'
CustomKeywords.'crm.FormHelper.setDate'(findTestObject('Page_MeetingSchedule/input_Date'), meeting_date)

'Langkah 6 - Pilih Time'
WebUI.selectOptionByLabel(findTestObject('Page_MeetingSchedule/select_Time'), meeting_time, false)

'Langkah 7 - Masukkan Agenda / Topic'
WebUI.setText(findTestObject('Page_MeetingSchedule/input_AgendaTopic'), meeting_agenda)

'Langkah 8 - Pilih Meeting Type Offline (Location)'
WebUI.click(findTestObject('Page_MeetingSchedule/radio_MeetingType_Offline'))

'Langkah 9 - Masukkan Location'
WebUI.setText(findTestObject('Page_MeetingSchedule/input_Location'), meeting_location)

'Langkah 10 - Pilih Frequency Weekly (repeats until canceled)'
WebUI.click(findTestObject('Page_MeetingSchedule/radio_Frequency_Weekly'))

'Langkah 11 - Klik tombol Save'
WebUI.click(findTestObject('Page_MeetingSchedule/btn_Save_CreateMeeting'))
WebUI.verifyElementPresent(findTestObject('Page_MeetingSchedule/card_Meeting_byCompanyAndTime', [('companyName') : meeting_company, ('timeRange') : meeting_time]), 20)

'Langkah 12 - Klik tombol > ke minggu berikutnya'
WebUI.click(findTestObject('Page_MeetingSchedule/btn_NextRange'))
WebUI.verifyElementPresent(findTestObject('Page_MeetingSchedule/card_Meeting_byCompanyAndTime', [('companyName') : meeting_company, ('timeRange') : meeting_time]), 20)

WebUI.delay(4)
WebUI.closeBrowser()
