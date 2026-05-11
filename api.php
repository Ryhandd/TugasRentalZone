<?php
/**
 * RentalZone API — Backend PHP untuk Laragon (MySQL)
 *
 * CARA SETUP:
 * 1. Buka Laragon, aktifkan Apache + MySQL
 * 2. Buat folder: C:\laragon\www\rentalzone\
 * 3. Taruh file ini: C:\laragon\www\rentalzone\api.php
 * 4. Taruh index.html: C:\laragon\www\rentalzone\index.html
 * 5. Buka http://localhost/rentalzone/index.html
 * 6. Klik "Init Database" di wizard untuk setup otomatis
 */

define('DB_HOST', 'localhost');
define('DB_USER', 'root');  // default Laragon
define('DB_PASS', '');      // default Laragon kosong
define('DB_NAME', 'rentalzone');

header('Content-Type: application/json; charset=UTF-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(200); exit; }

function getDB() {
    $c = new mysqli(DB_HOST, DB_USER, DB_PASS, DB_NAME);
    if ($c->connect_error) { resp(false, null, 'Koneksi gagal: '.$c->connect_error, 500); exit; }
    $c->set_charset('utf8mb4');
    return $c;
}
function resp($ok, $data=null, $err='', $code=200) {
    http_response_code($code);
    echo json_encode($ok ? ['success'=>true,'data'=>$data] : ['success'=>false,'error'=>$err]);
}
function gid() { return bin2hex(random_bytes(16)); }

$action = $_GET['action'] ?? '';
$b      = json_decode(file_get_contents('php://input'), true) ?? [];

switch ($action) {

case 'test':
    $c = new mysqli(DB_HOST, DB_USER, DB_PASS);
    $c->connect_error ? resp(false,null,'Koneksi MySQL gagal: '.$c->connect_error,500) : resp(true,'OK');
    break;

case 'init':
    $c = new mysqli(DB_HOST, DB_USER, DB_PASS);
    if ($c->connect_error) { resp(false,null,'MySQL gagal: '.$c->connect_error,500); break; }
    $c->set_charset('utf8mb4');
    $c->query("CREATE DATABASE IF NOT EXISTS `rentalzone` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $c->select_db('rentalzone');
    $sqls = [
        "CREATE TABLE IF NOT EXISTS units (
            id VARCHAR(32) PRIMARY KEY, nomor INT NOT NULL, tipe VARCHAR(50) NOT NULL,
            harga INT NOT NULL DEFAULT 10000, created_at DATETIME DEFAULT NOW())",
        "CREATE TABLE IF NOT EXISTS sessions (
            id VARCHAR(32) PRIMARY KEY, unit_id VARCHAR(32), unit_name VARCHAR(100) NOT NULL,
            customer VARCHAR(100) NOT NULL DEFAULT 'Guest', console_type VARCHAR(50) NOT NULL DEFAULT 'PS3',
            start_time DATETIME NOT NULL, end_time DATETIME NOT NULL,
            duration_minutes INT NOT NULL, harga INT NOT NULL DEFAULT 10000, created_at DATETIME DEFAULT NOW())",
        "CREATE TABLE IF NOT EXISTS saved_sessions (
            id VARCHAR(32) PRIMARY KEY, unit_id VARCHAR(32), unit_name VARCHAR(100) NOT NULL,
            customer VARCHAR(100) NOT NULL DEFAULT 'Guest', console_type VARCHAR(50) NOT NULL DEFAULT 'PS3',
            remaining_minutes INT NOT NULL, saved_at DATETIME DEFAULT NOW())",
        "CREATE TABLE IF NOT EXISTS history (
            id VARCHAR(32) PRIMARY KEY, unit_name VARCHAR(100) NOT NULL, tipe VARCHAR(50),
            console_type VARCHAR(50), customer VARCHAR(100) NOT NULL DEFAULT 'Guest',
            duration_minutes INT NOT NULL, total INT NOT NULL,
            start_time DATETIME NOT NULL, end_time DATETIME NOT NULL, created_at DATETIME DEFAULT NOW())"
    ];
    foreach ($sqls as $q) { if (!$c->query($q)) { resp(false,null,'Error: '.$c->error,500); exit; } }
    $row = $c->query("SELECT COUNT(*) c FROM units")->fetch_assoc();
    if ($row['c'] == 0) {
        $st = $c->prepare("INSERT INTO units (id,nomor,tipe,harga) VALUES (?,?,?,?)");
        foreach ([[1,'PS5',15000],[2,'PS5',15000],[3,'PS4',10000],[4,'PS4',10000],[5,'PS3',8000]] as $r) {
            $id=$r[0]; $n=(int)$r[0]; $tp=$r[1]; $h=(int)$r[2]; $xid=gid();
            $st->bind_param('sisi',$xid,$n,$tp,$h); $st->execute();
        }
    }
    resp(true,'Database rentalzone siap!');
    break;

case 'fetch_all':
    $db = getDB();
    $u  = $db->query("SELECT * FROM units ORDER BY nomor")->fetch_all(MYSQLI_ASSOC);
    $s  = $db->query("SELECT * FROM sessions ORDER BY start_time")->fetch_all(MYSQLI_ASSOC);
    $sv = $db->query("SELECT * FROM saved_sessions ORDER BY saved_at")->fetch_all(MYSQLI_ASSOC);
    $h  = $db->query("SELECT * FROM history ORDER BY created_at DESC")->fetch_all(MYSQLI_ASSOC);
    foreach ($u  as &$x) { $x['nomor']=(int)$x['nomor']; $x['harga']=(int)$x['harga']; }
    foreach ($s  as &$x) { $x['duration_minutes']=(int)$x['duration_minutes']; $x['harga']=(int)$x['harga']; }
    foreach ($sv as &$x) { $x['remaining_minutes']=(int)$x['remaining_minutes']; }
    foreach ($h  as &$x) { $x['duration_minutes']=(int)$x['duration_minutes']; $x['total']=(int)$x['total']; }
    resp(true,['units'=>$u,'sessions'=>$s,'saved'=>$sv,'history'=>$h]);
    break;

case 'unit_add':
    $db=$db=getDB(); $id=gid(); $no=(int)($b['nomor']??0); $tp=$b['tipe']??''; $hr=(int)($b['harga']??10000);
    $st=$db->prepare("INSERT INTO units (id,nomor,tipe,harga) VALUES (?,?,?,?)");
    $st->bind_param('sisi',$id,$no,$tp,$hr); $st->execute() ? resp(true,$id) : resp(false,null,$db->error,500); break;

case 'unit_edit':
    $db=getDB(); $id=$b['id']??''; $no=(int)($b['nomor']??0); $tp=$b['tipe']??''; $hr=(int)($b['harga']??10000);
    $st=$db->prepare("UPDATE units SET nomor=?,tipe=?,harga=? WHERE id=?");
    $st->bind_param('isis',$no,$tp,$hr,$id); $st->execute() ? resp(true,'ok') : resp(false,null,$db->error,500); break;

case 'unit_delete':
    $db=getDB(); $id=$b['id']??'';
    foreach(["DELETE FROM sessions WHERE unit_id=?","DELETE FROM saved_sessions WHERE unit_id=?","DELETE FROM units WHERE id=?"] as $q) {
        $st=$db->prepare($q); $st->bind_param('s',$id); $st->execute();
    }
    resp(true,'ok'); break;

case 'session_start':
    $db=getDB(); $id=gid();
    $uid=$b['unit_id']??''; $un=$b['unit_name']??''; $cu=$b['customer']??'Guest';
    $ct=$b['console_type']??'PS3'; $st2=$b['start_time']??date('Y-m-d H:i:s');
    $et=$b['end_time']??date('Y-m-d H:i:s'); $dur=(int)($b['duration_minutes']??60); $hr=(int)($b['harga']??10000);
    $ps=$db->prepare("INSERT INTO sessions (id,unit_id,unit_name,customer,console_type,start_time,end_time,duration_minutes,harga) VALUES (?,?,?,?,?,?,?,?,?)");
    $ps->bind_param('sssssssii',$id,$uid,$un,$cu,$ct,$st2,$et,$dur,$hr);
    $ps->execute() ? resp(true,$id) : resp(false,null,$db->error,500); break;

case 'session_extend':
    $db=getDB(); $id=$b['id']??''; $et=$b['end_time']??''; $dur=(int)($b['duration_minutes']??0);
    $ps=$db->prepare("UPDATE sessions SET end_time=?,duration_minutes=? WHERE id=?");
    $ps->bind_param('sis',$et,$dur,$id); $ps->execute() ? resp(true,'ok') : resp(false,null,$db->error,500); break;

case 'session_delete':
    $db=getDB(); $id=$b['id']??'';
    $ps=$db->prepare("DELETE FROM sessions WHERE id=?");
    $ps->bind_param('s',$id); $ps->execute() ? resp(true,'ok') : resp(false,null,$db->error,500); break;

case 'saved_add':
    $db=getDB(); $id=gid();
    $uid=$b['unit_id']??null; $un=$b['unit_name']??''; $cu=$b['customer']??'Guest';
    $ct=$b['console_type']??'PS3'; $rm=(int)($b['remaining_minutes']??0); $now=date('Y-m-d H:i:s');
    $ps=$db->prepare("INSERT INTO saved_sessions (id,unit_id,unit_name,customer,console_type,remaining_minutes,saved_at) VALUES (?,?,?,?,?,?,?)");
    $ps->bind_param('sssssis',$id,$uid,$un,$cu,$ct,$rm,$now);
    $ps->execute() ? resp(true,$id) : resp(false,null,$db->error,500); break;

case 'saved_delete':
    $db=getDB(); $id=$b['id']??'';
    $ps=$db->prepare("DELETE FROM saved_sessions WHERE id=?");
    $ps->bind_param('s',$id); $ps->execute() ? resp(true,'ok') : resp(false,null,$db->error,500); break;

case 'history_add':
    $db=getDB(); $id=gid();
    $un=$b['unit_name']??''; $tp=$b['tipe']??''; $ct=$b['console_type']??'';
    $cu=$b['customer']??'Guest'; $dur=(int)($b['duration_minutes']??0); $tot=(int)($b['total']??0);
    $st2=$b['start_time']??date('Y-m-d H:i:s'); $et=$b['end_time']??date('Y-m-d H:i:s'); $now=date('Y-m-d H:i:s');
    $ps=$db->prepare("INSERT INTO history (id,unit_name,tipe,console_type,customer,duration_minutes,total,start_time,end_time,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)");
    $ps->bind_param('sssssiiiss',$id,$un,$tp,$ct,$cu,$dur,$tot,$st2,$et,$now);
    $ps->execute() ? resp(true,$id) : resp(false,null,$db->error,500); break;

case 'history_delete':
    $db=getDB(); $id=$b['id']??'';
    $ps=$db->prepare("DELETE FROM history WHERE id=?");
    $ps->bind_param('s',$id); $ps->execute() ? resp(true,'ok') : resp(false,null,$db->error,500); break;

case 'history_delete_all':
    $db=getDB();
    $db->query("TRUNCATE TABLE history") ? resp(true,'ok') : resp(false,null,$db->error,500); break;

default:
    resp(false,null,"Action tidak dikenal: '$action'", 404);
}