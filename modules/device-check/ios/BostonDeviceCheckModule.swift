import DeviceCheck
import ExpoModulesCore

public class BostonDeviceCheckModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BostonDeviceCheck")

    Constant("isSupported") {
      DCDevice.current.isSupported
    }

    AsyncFunction("generateTokenAsync") { (promise: Promise) in
      DCDevice.current.generateToken { token, error in
        if let token = token {
          promise.resolve(token.base64EncodedString())
        } else {
          promise.reject("ERR_DEVICE_CHECK", error?.localizedDescription ?? "DeviceCheck token unavailable")
        }
      }
    }
  }
}
