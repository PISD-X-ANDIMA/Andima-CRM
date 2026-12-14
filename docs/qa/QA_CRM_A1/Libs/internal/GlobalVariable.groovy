package internal

import com.kms.katalon.core.configuration.RunConfiguration
import com.kms.katalon.core.main.TestCaseMain


/**
 * This class is generated automatically by Katalon Studio and should not be modified or deleted.
 */
public class GlobalVariable {
     
    /**
     * <p></p>
     */
    public static Object url_andima
     
    /**
     * <p></p>
     */
    public static Object se_email_samuel
     
    /**
     * <p></p>
     */
    public static Object se_password_samuel
     
    /**
     * <p></p>
     */
    public static Object mgr_email_kentson
     
    /**
     * <p></p>
     */
    public static Object mgr_password_kentson
     

    static {
        try {
            def selectedVariables = TestCaseMain.getGlobalVariables('default')
			selectedVariables += TestCaseMain.getGlobalVariables(RunConfiguration.getExecutionProfile())
    
            url_andima = selectedVariables['url_andima']
            se_email_samuel = selectedVariables['se_email_samuel']
            se_password_samuel = selectedVariables['se_password_samuel']
            mgr_email_kentson = selectedVariables['mgr_email_kentson']
            mgr_password_kentson = selectedVariables['mgr_password_kentson']
            
        } catch (Exception e) {
            TestCaseMain.logGlobalVariableError(e)
        }
    }
}
