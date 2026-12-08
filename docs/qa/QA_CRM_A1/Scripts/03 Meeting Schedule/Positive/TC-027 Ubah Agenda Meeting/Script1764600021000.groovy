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

'Langkah 3 - Pilih tanggal meeting pada pemilih rentang tanggal'
WebUI.click(findTestObject('Page_MeetingSchedule/btn_PemilihRentangTanggal'))

WebUI.verifyElementPresent(findTestObject('Page_MeetingSchedule/input_TanggalReferensi'), 10)

CustomKeywords.'crm.FormHelper.setDate'(findTestObject('Page_MeetingSchedule/input_TanggalReferensi'), meeting_date)

WebUI.click(findTestObject('Page_MeetingSchedule/btn_View_Day'))

'Langkah 4 - Klik kartu meeting PT Cipta Sarana Transindo pada slot 10:00 - 11:00'
WebUI.click(findTestObject('Page_MeetingSchedule/card_Meeting_byCompanyAndTime', [('companyName') : meeting_company, ('timeRange') : meeting_time]))

WebUI.verifyElementPresent(findTestObject('Page_MeetingSchedule/heading_MeetingDetails'), 15)

'Langkah 5 - Klik tombol Edit'
WebUI.click(findTestObject('Page_MeetingSchedule/btn_Edit_MeetingDetails'))

WebUI.verifyElementPresent(findTestObject('Page_MeetingSchedule/heading_EditMeeting'), 10)

WebUI.verifyElementHasAttribute(findTestObject('Page_MeetingSchedule/select_Company_EditMeeting'), 'disabled', 5, FailureHandling.CONTINUE_ON_FAILURE)

'Langkah 6 - Ubah Agenda / Topic'
WebUI.setText(findTestObject('Page_MeetingSchedule/input_AgendaTopic_EditMeeting'), agenda_baru)

'Langkah 7 - Klik tombol Save'
WebUI.click(findTestObject('Page_MeetingSchedule/btn_Save_EditMeeting'))

WebUI.verifyElementPresent(findTestObject('Page_MeetingSchedule/card_Meeting_byAgendaAndTime', [('agenda') : agenda_baru, ('timeRange') : meeting_time]), 30)

'(verifikasi Buka kembali kartu meeting dan pastikan agenda baru tersimpan)'
WebUI.click(findTestObject('Page_MeetingSchedule/card_Meeting_byAgendaAndTime', [('agenda') : agenda_baru, ('timeRange') : meeting_time]))

WebUI.verifyElementPresent(findTestObject('Page_MeetingSchedule/txt_Detail_Agenda_byText', [('agenda') : agenda_baru]), 
    15)

WebUI.delay(4)

WebUI.closeBrowser()

