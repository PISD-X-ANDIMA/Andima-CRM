package crm

import com.kms.katalon.core.annotation.Keyword
import com.kms.katalon.core.util.KeywordUtil
import com.kms.katalon.core.webui.keyword.WebUiBuiltInKeywords as WebUI

/**
 * Memastikan berkas hasil Export benar-benar terunduh ke folder Downloads.
 */
class DownloadHelper {

	@Keyword
	def verifyFileDownloaded(String extension, int timeoutSeconds) {
		File downloads = new File(System.getProperty('user.home'), 'Downloads')
		long batasWaktu = System.currentTimeMillis() - 15000
		for (int i = 0; i < timeoutSeconds; i++) {
			File[] files = downloads.listFiles()
			if (files != null) {
				File found = files.find { File f -> f.isFile() && f.getName().toLowerCase().endsWith(extension.toLowerCase()) && f.lastModified() >= batasWaktu }
				if (found != null) {
					KeywordUtil.markPassed('Berkas terunduh: ' + found.getAbsolutePath())
					return found.getAbsolutePath()
				}
			}
			WebUI.delay(1)
		}
		KeywordUtil.markFailed('Tidak ada berkas ' + extension + ' baru di folder ' + downloads.getAbsolutePath())
		return null
	}
}
