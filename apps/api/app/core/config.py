from pydantic import field_validator
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    database_url: str = "postgresql+asyncpg://mte:mte@db:5432/mte"
    max_upload_mb: int = 50
    jwt_secret: str = "ganti-di-production"
    jwt_exp_min: int = 60
    jwt_refresh_days: int = 7
    admin_username: str = "admin"
    admin_password: str = "ganti-sekarang"
    upload_dir: str = "/data/uploads"
    yazu_sheet_id: str = "1c9QKXeuf5bGHL7kRpR0v9cFoaMu3Fx3Kzxk_ZMsQDGE"
    yazu_sheet_gid: int = 846518658
    # Yazu Daily Check — sheet kedua (checklist harian unit), format kolom sedikit
    # beda dari P2H: tanpa kolom USER/jumlah lamp, checklist level & kebocoran,
    # plus blok STATUS CLOSE / PIC CLOSE / NRP CLOSE / TGL CLOSE / ACTION COMMENT.
    yazu_dc_sheet_id: str = "1TLUMzLruxkvpHOeB1A3K6Fy4EAGlr7s0Nv0DYN7yYGg"
    yazu_dc_sheet_gid: int = 0
    # Yazu Pumping P2H — satu spreadsheet, tiga tab (gid berbeda):
    # primer / mhp / booster. Kolom checklist beda tipis antar tab.
    yazu_pumping_sheet_id: str = "1H9Hr36a4UVCHRkE799AyaCrsfDfNFYYZwYLev1wIgpI"
    yazu_pumping_gid_primer: int = 1718277338
    yazu_pumping_gid_mhp: int = 40942257
    yazu_pumping_gid_booster: int = 1548923775
    # Yazu Pumping Daily Check — spreadsheet yang sama dengan P2H, tiga tab
    # (gid berbeda): primer / mhp / booster. Header lebih ringkas dari P2H:
    #   Waktu, ID Unit, HM, Nama, NRP, Role, Lokasi, Link Lokasi, Akurasi,
    #   Backlog (JSON item OPEN/CLOSED), Fungsi Loto, Fungsi Emergency Stop,
    #   Fungsi Control Panel, Komentar, Layak Operasi
    yazu_pumping_dc_sheet_id: str = "1H9Hr36a4UVCHRkE799AyaCrsfDfNFYYZwYLev1wIgpI"
    yazu_pumping_dc_gid_primer: int = 258487670
    yazu_pumping_dc_gid_mhp: int = 359555334
    yazu_pumping_dc_gid_booster: int = 1301719762

    # Google Drive sync "Update Data" — folder publik (share: anyone with link).
    # drive_api_key opsional; tanpa key, daftar file diambil dari halaman
    # embedded folder publik. Unduhan file dilakukan via link publik.
    drive_folder_id: str = "1nlb4LPbX68CiB4V6QXJ-O9hc-vlqrKi4"
    drive_api_key: str = ""

    @field_validator("database_url", mode="before")
    @classmethod
    def _force_asyncpg(cls, v: str) -> str:
        # Kebal terhadap .env / shell yang menulis postgresql:// tanpa driver.
        # SQLAlchemy async engine butuh postgresql+asyncpg://
        if isinstance(v, str):
            v = v.strip().strip('"').strip("'")
            if v.startswith("postgres://"):
                v = "postgresql+asyncpg://" + v[len("postgres://"):]
            elif v.startswith("postgresql://"):
                v = "postgresql+asyncpg://" + v[len("postgresql://"):]
        return v

    class Config:
        env_file = ".env"

    @property
    def yazu_csv_url(self) -> str:
        return f"https://docs.google.com/spreadsheets/d/{self.yazu_sheet_id}/gviz/tq?tqx=out:csv&gid={self.yazu_sheet_gid}"

    @property
    def yazu_dc_csv_url(self) -> str:
        return f"https://docs.google.com/spreadsheets/d/{self.yazu_dc_sheet_id}/gviz/tq?tqx=out:csv&gid={self.yazu_dc_sheet_gid}"

    def yazu_pumping_csv_url(self, kategori: str) -> str:
        gid = {
            "primer": self.yazu_pumping_gid_primer,
            "mhp": self.yazu_pumping_gid_mhp,
            "booster": self.yazu_pumping_gid_booster,
        }[kategori]
        return f"https://docs.google.com/spreadsheets/d/{self.yazu_pumping_sheet_id}/gviz/tq?tqx=out:csv&gid={gid}"

    def yazu_pumping_dc_csv_url(self, kategori: str) -> str:
        gid = {
            "primer": self.yazu_pumping_dc_gid_primer,
            "mhp": self.yazu_pumping_dc_gid_mhp,
            "booster": self.yazu_pumping_dc_gid_booster,
        }[kategori]
        return f"https://docs.google.com/spreadsheets/d/{self.yazu_pumping_dc_sheet_id}/gviz/tq?tqx=out:csv&gid={gid}"

settings = Settings()
