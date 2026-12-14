package crm

import java.text.SimpleDateFormat

import org.openqa.selenium.WebElement

import com.kms.katalon.core.annotation.Keyword
import com.kms.katalon.core.testobject.TestObject
import com.kms.katalon.core.webui.keyword.WebUiBuiltInKeywords as WebUI

/**
 * Mengisi kolom tanggal (input type="date").
 * Format tanggal pada variabel: dd/MM/yyyy (contoh: 14/12/2026).
 * Diisi lewat JavaScript agar tidak bergantung pada format tanggal bawaan Windows / Chrome.
 */
class FormHelper {

	@Keyword
	def setDate(TestObject dateInput, String tanggal) {
		String isoDate = new SimpleDateFormat('yyyy-MM-dd').format(new SimpleDateFormat('dd/MM/yyyy').parse(tanggal))
		WebElement element = WebUI.findWebElement(dateInput, 10)
		String js = "var el = arguments[0];" +
				"var setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;" +
				"setter.call(el, arguments[1]);" +
				"el.dispatchEvent(new Event('input', { bubbles: true }));" +
				"el.dispatchEvent(new Event('change', { bubbles: true }));"
		WebUI.executeJavaScript(js, Arrays.asList(element, isoDate))
		WebUI.delay(1)
	}
}
