package crm

import com.kms.katalon.core.annotation.Keyword
import com.kms.katalon.core.util.KeywordUtil
import com.kms.katalon.core.webui.driver.DriverFactory
import com.kms.katalon.core.webui.keyword.WebUiBuiltInKeywords as WebUI

/**
 * Memastikan jendela baru (misalnya jendela cetak PDF) sudah terbuka.
 */
class WindowHelper {

	@Keyword
	def verifyJumlahJendela(int jumlahDiharapkan, int timeoutSeconds) {
		int jumlah = 0
		for (int i = 0; i <= timeoutSeconds; i++) {
			jumlah = DriverFactory.getWebDriver().getWindowHandles().size()
			if (jumlah >= jumlahDiharapkan) {
				KeywordUtil.markPassed('Jumlah jendela terbuka: ' + jumlah)
				return jumlah
			}
			WebUI.delay(1)
		}
		KeywordUtil.markFailed('Jendela yang terbuka hanya ' + jumlah + ', seharusnya ' + jumlahDiharapkan)
		return jumlah
	}
}
